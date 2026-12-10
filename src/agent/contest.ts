/**
 * Community contests: an organizer funds a prize into the Solana escrow, members guess the token's
 * price at the deadline for free, Whistle settles with rule v1 and pays the closest guess.
 * NO CONTEST (or no entries) refunds the organizer. Players never pay anything.
 *
 * AWAITING_FUNDS -> OPEN -> CLOSED -> DECIDED -> [DISPUTED] -> FINAL
 *                 \-> EXPIRED (never funded)
 */
import { PublicKey, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { logFailure, nowIso, all, get, run } from "../db";
import { findTokenCandidates, pickToken, selectPools, fetchSeries, secondPath } from "../core/market";
import { CURRENT_RULE_VERSION, getRules } from "../core/rules";
import { floorMinute, isoToSec, pricePoint, type PoolSeries } from "../core/engine";
import { checkDispute, type DisputeResult } from "../core/dispute";
import { hashCanonical } from "../core/canonical";
import { fmtUsd } from "../core/explain";
import type { PoolRef, TokenRef } from "../core/terms";
import { draftDeadline, ruleParse, parseNumber } from "./draft";
import { TZ_LABEL } from "./time";
import { addEvidence, getEvidence, groupTz, newId, upsertUser } from "./store";
import { cg, chain, type Party } from "./service";
import { explorerTx, readContest } from "../solana/client";

export type ContestStatus = "AWAITING_FUNDS" | "OPEN" | "CLOSED" | "DECIDED" | "DISPUTED" | "FINAL" | "EXPIRED";

export interface ContestRow {
  id: string;
  chat_id: string | null;
  title: string;
  organizer: string;
  organizer_wallet: string | null;
  token_json: string;
  pools_json: string;
  deadline_utc: string;
  entries_close_utc: string;
  prize_lamports: number;
  status: ContestStatus;
  terms_hash: string | null;
  create_tx: string | null;
  fund_tx: string | null;
  verdict_json: string | null;
  verdict_hash: string | null;
  decided_at: string | null;
  final_at: string | null;
  final_json: string | null;
  dispute_json: string | null;
  final_tx: string | null;
  pay_tx: string | null;
  refund_tx: string | null;
  winner_tg: string | null;
  message_id: number | null;
  lang: string | null;
  last_error: string | null;
  attempts: number;
  next_attempt_at: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface ContestTerms {
  kind: "closest_guess";
  contest_id: string;
  title: string;
  token: TokenRef;
  pools: PoolRef[];
  deadline_utc: string;
  entries_close_utc: string;
  prize_lamports: number;
  tie_break: "earliest_entry";
  rule_version: string;
  organizer_tg: string;
}

export interface ContestVerdict {
  outcome: "WINNER" | "NO_CONTEST";
  price?: number;
  no_contest?: { code: string; detail: string };
  winner?: { tg_id: string; username: string | null; guess: string; wallet: string; error_pct: number };
  ranking: Array<{ tg_id: string; username: string | null; guess: string; error_pct: number }>;
  entries: number;
  reason?: string;
}

export interface Entry {
  contest_id: string;
  tg_id: string;
  username: string | null;
  guess: string;
  wallet: string | null;
  created_at: string;
}

export const CONTEST_RULES = { min_lead_hours: 2, entries_close_before_min: 60, min_prize_sol: 0.01, max_prize_sol: 1000 };

export async function getContest(id: string): Promise<ContestRow | undefined> {
  return (await get("SELECT * FROM contests WHERE id = ?", id)) as ContestRow | undefined;
}

export function contestTerms(c: ContestRow): ContestTerms {
  return {
    kind: "closest_guess",
    contest_id: c.id,
    title: c.title,
    token: JSON.parse(c.token_json) as TokenRef,
    pools: JSON.parse(c.pools_json) as PoolRef[],
    deadline_utc: c.deadline_utc,
    entries_close_utc: c.entries_close_utc,
    prize_lamports: c.prize_lamports,
    tie_break: "earliest_entry",
    rule_version: CURRENT_RULE_VERSION,
    organizer_tg: c.organizer,
  };
}

async function update(id: string, f: Partial<ContestRow>): Promise<void> {
  const keys = Object.keys(f);
  if (!keys.length) return;
  (await run(`UPDATE contests SET ${keys.map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...keys.map((k) => (f as Record<string, unknown>)[k] as never), nowIso(), id));
}

async function move(id: string, from: ContestStatus[], to: ContestStatus, f: Partial<ContestRow> = {}): Promise<boolean> {
  const keys = Object.keys(f);
  const sets = ["status = ?", ...keys.map((k) => `${k} = ?`), "updated_at = ?"].join(", ");
  const r = (await run(`UPDATE contests SET ${sets} WHERE id = ? AND status IN (${from.map(() => "?").join(",")})`, to, ...keys.map((k) => (f as Record<string, unknown>)[k] as never), nowIso(), id, ...from));
  return Number(r.changes) === 1;
}

export async function entries(id: string): Promise<Entry[]> {
  return (await all("SELECT * FROM contest_entries WHERE contest_id = ? ORDER BY created_at, rowid", id)) as unknown as Entry[];
}

export async function latestOpenContest(chatId: string): Promise<ContestRow | undefined> {
  return (await get("SELECT * FROM contests WHERE chat_id = ? AND status = 'OPEN' ORDER BY created_at DESC LIMIT 1", chatId)) as ContestRow | undefined;
}

// ---------------- create ----------------

export type CreateResult = { ok: true; id: string } | { ok: false; reason: string };

const USAGE = "Usage: /contest BONK Friday 20:00 WIB prize 0.5 SOL";

/** "/contest BONK Friday 20:00 WIB prize 0.5 SOL" -> contest awaiting the organizer's escrow deposit. */
export async function createContest(chatId: string, organizer: Party, text: string, nowMs = Date.now()): Promise<CreateResult> {
  await upsertUser(organizer.tg_id, organizer.username);
  const pm = /\b(?:prize|hadiah)\s*:?\s*([\d.,]+)\s*SOL\b/i.exec(text);
  if (!pm) return { ok: false, reason: `Say the prize in SOL. ${USAGE}` };
  const prizeSol = Number(parseNumber(pm[1]!));
  if (!(prizeSol >= CONTEST_RULES.min_prize_sol && prizeSol <= CONTEST_RULES.max_prize_sol)) return { ok: false, reason: `Prize must be between ${CONTEST_RULES.min_prize_sol} and ${CONTEST_RULES.max_prize_sol} SOL.` };
  const rest = text.replace(pm[0], " ");
  const gtz = await groupTz(chatId);
  const d = ruleParse(rest, nowMs, gtz ?? process.env.DEFAULT_TZ ?? "Asia/Jakarta");
  if (!d.token) return { ok: false, reason: `Which token? ${USAGE}` };
  if (d.relative_minutes === null && (!d.date || !d.time || d.date_vague)) return { ok: false, reason: `Give an exact day and time for the deadline. ${USAGE}` };
  if (d.relative_minutes === null && !d.tz && !gtz) return { ok: false, reason: `Add a time zone (WIB, UTC, ...) or set one with /tz. ${USAGE}` };
  const dl = draftDeadline(d, nowMs, gtz);
  if (!dl) return { ok: false, reason: USAGE };
  const D = Date.parse(dl.iso);
  const rules = getRules(CURRENT_RULE_VERSION);
  if (D < nowMs + CONTEST_RULES.min_lead_hours * 3600e3) return { ok: false, reason: `The deadline must be at least ${CONTEST_RULES.min_lead_hours} hours away so members have time to enter.` };
  if (D > nowMs + rules.max_duration_days * 86400e3) return { ok: false, reason: `The deadline must be within ${rules.max_duration_days} days.` };

  let token: TokenRef;
  let pools: PoolRef[];
  try {
    const { candidates } = await findTokenCandidates(cg(), d.token);
    const pick = pickToken(candidates);
    if (pick.kind === "none") return { ok: false, reason: `I couldn't find ${d.token} on Solana in CoinGecko's data.` };
    if (pick.kind === "ask") return { ok: false, reason: `${d.token} matches several tokens. Use the mint address instead: ${pick.options.map((o) => `${o.name} ${o.mint}`).join(" · ")}` };
    token = pick.token;
    const sel = await selectPools(cg(), token.mint, rules);
    if (sel.pools.length < rules.min_valid_pools) return { ok: false, reason: `${token.symbol} has too few reliable pools to referee.` };
    pools = sel.pools;
  } catch (e) {
    logFailure("contest.create", null, e);
    return { ok: false, reason: "CoinGecko data is not reachable right now. Try again in a minute." };
  }
  const id = newId();
  const close = new Date(D - CONTEST_RULES.entries_close_before_min * 60000).toISOString();
  const local = new Intl.DateTimeFormat("en-GB", { timeZone: dl.tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(D));
  const title = `${token.symbol} price on ${local} ${TZ_LABEL[dl.tz] ?? dl.tz}`;
  const now = nowIso();
  (await run(`INSERT INTO contests (id, chat_id, title, organizer, token_json, pools_json, deadline_utc, entries_close_utc, prize_lamports, status, lang, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, chatId, title, organizer.tg_id, JSON.stringify(token), JSON.stringify(pools), dl.iso, close, Math.round(prizeSol * LAMPORTS_PER_SOL), "AWAITING_FUNDS", d.lang, now, now));
  const row = (await getContest(id))!;
  const th = hashCanonical(contestTerms(row));
  await update(id, { terms_hash: th });
  await addEvidence(id, "lock", { kind: "compute", title: "Contest rules fixed", detail: "SHA-256 of the canonical contest rules JSON. The organizer's wallet commits it on Solana when funding.", numbers: { terms_hash: th, pools: pools.map((p) => p.address) } as never });
  return { ok: true, id };
}

// ---------------- funding ----------------

/** Called after the organizer's wallet sent create+fund. Opens entries only if the chain agrees. */
export async function confirmFunding(id: string, signature: string | null): Promise<{ ok: boolean; reason?: string }> {
  const c = await getContest(id);
  if (!c) return { ok: false, reason: "Not found." };
  if (c.status !== "AWAITING_FUNDS") return { ok: c.status === "OPEN", reason: c.status === "OPEN" ? undefined : "Contest is not waiting for funds." };
  const ch = chain();
  if (!ch) return { ok: false, reason: "Solana is not configured on this server." };
  const acc = await readContest(ch.conn, id);
  if (!acc) return { ok: false, reason: "Contest account not found on Solana yet." };
  if (acc.termsHash !== c.terms_hash) return { ok: false, reason: "The rules hash on Solana does not match." };
  if (acc.referee !== ch.authority.publicKey.toBase58()) return { ok: false, reason: "The contest names a different referee." };
  if (acc.funded < c.prize_lamports) return { ok: false, reason: `Vault holds ${acc.funded / LAMPORTS_PER_SOL} SOL; the prize is ${c.prize_lamports / LAMPORTS_PER_SOL} SOL.` };
  if (!await move(id, ["AWAITING_FUNDS"], "OPEN", { organizer_wallet: acc.organizer, fund_tx: signature, create_tx: signature })) return { ok: true };
  await addEvidence(id, "lock", { kind: "chain", title: "Prize escrowed on Solana", detail: signature ? explorerTx(signature) : "confirmed by reading the contest account", numbers: { funded_lamports: acc.funded, organizer_wallet: acc.organizer } as never });
  return { ok: true };
}

// ---------------- entries ----------------

export async function enter(id: string, user: Party, guessText: string, wallet: string | null, nowMs = Date.now()): Promise<{ ok: boolean; reason?: string }> {
  const c = await getContest(id);
  if (!c || c.status !== "OPEN") return { ok: false, reason: "This contest is not open for entries." };
  if (nowMs >= Date.parse(c.entries_close_utc)) return { ok: false, reason: "Entries are closed." };
  if (user.tg_id === c.organizer) return { ok: false, reason: "The organizer can't enter their own contest." };
  const g = parseNumber(guessText.replace(/^\$/, ""));
  if (!g || !(Number(g) > 0)) return { ok: false, reason: "Send a price, e.g. /guess 0.0000021" };
  if (!wallet) return { ok: false, reason: "Link a Solana wallet first with /link, so the prize can be paid to you." };
  await upsertUser(user.tg_id, user.username);
  const exists = (await get("SELECT 1 FROM contest_entries WHERE contest_id = ? AND tg_id = ?", id, user.tg_id));
  if (exists) return { ok: false, reason: "You already entered. One guess per person." };
  (await run("INSERT INTO contest_entries (contest_id, tg_id, username, guess, wallet, created_at) VALUES (?,?,?,?,?,?)", id, user.tg_id, user.username, g, wallet, new Date(nowMs).toISOString()));
  return { ok: true };
}

/** Closest guess wins; ties go to the earliest entry. Pure, exported for tests. */
export function rankEntries(list: Entry[], price: number): ContestVerdict["ranking"] {
  return list
    .map((e, i) => ({ e, i, err: Math.abs(Number(e.guess) - price) }))
    .sort((a, b) => a.err - b.err || a.i - b.i)
    .map(({ e, err }) => ({ tg_id: e.tg_id, username: e.username, guess: e.guess, error_pct: (err / price) * 100 }));
}

// ---------------- settle ----------------

async function settle(c: ContestRow, nowMs: number): Promise<"decided" | "retry" | "skip"> {
  const t = contestTerms(c);
  const cfg = getRules(t.rule_version);
  const D = floorMinute(isoToSec(t.deadline_utc));
  if (nowMs / 1000 < D + cfg.settle_delay_min * 60) return "skip";
  const list = await entries(c.id);
  let v: ContestVerdict;
  if (list.length === 0) {
    v = { outcome: "NO_CONTEST", ranking: [], entries: 0, reason: "No entries. The prize goes back to the organizer." };
  } else {
    let series: PoolSeries[];
    try {
      const r = await fetchSeries(cg(), t.pools, t.token.mint, D - (cfg.window_min + cfg.max_staleness_min + 2) * 60, D);
      for (const call of r.calls) await addEvidence(c.id, "resolve", { kind: "fetch", title: "Minute candles", ...call });
      if (r.errors.length && c.attempts + 1 < cfg.fetch_attempts) {
        await update(c.id, { attempts: c.attempts + 1, next_attempt_at: new Date(nowMs + (cfg.fetch_span_min / cfg.fetch_attempts) * 60000).toISOString(), last_error: r.errors.join("; ").slice(0, 400) });
        return "retry";
      }
      series = r.series;
    } catch (e) {
      logFailure("contest.settle", c.id, e);
      if (c.attempts + 1 < cfg.fetch_attempts) {
        await update(c.id, { attempts: c.attempts + 1, next_attempt_at: new Date(nowMs + 10 * 60000).toISOString() });
        return "retry";
      }
      series = t.pools.map((p) => ({ pool: p, candles: null }));
    }
    const pp = pricePoint(series, D, cfg);
    await addEvidence(c.id, "resolve", { kind: "compute", title: "Price at the deadline (rule v1)", numbers: { price: pp.p ?? null, spread_pct: pp.spread_pct ?? null, valid_pools: pp.valid_pools, pools: pp.pools.map((r) => ({ name: r.name, valid: r.valid, invalid_reason: r.invalid_reason ?? null, p_pool: r.p_pool ?? null })) } as never });
    if (pp.no_contest || pp.p === undefined) {
      v = { outcome: "NO_CONTEST", no_contest: pp.no_contest ?? { code: "data_unavailable", detail: "No price." }, ranking: [], entries: list.length, reason: "The data was not clean enough to pick a winner. The prize goes back to the organizer." };
    } else {
      const ranking = rankEntries(list, pp.p);
      const top = ranking[0]!;
      const e = list.find((x) => x.tg_id === top.tg_id)!;
      v = { outcome: "WINNER", price: pp.p, ranking: ranking.slice(0, 20), entries: list.length, winner: { ...top, wallet: e.wallet! } };
    }
  }
  const vHash = hashCanonical({ contest_id: c.id, terms_hash: c.terms_hash, verdict: v });
  await addEvidence(c.id, "resolve", { kind: "decision", title: v.outcome === "WINNER" ? `Winner: closest guess ${v.winner!.guess}` : "No contest: refund", numbers: { verdict_hash: vHash } });
  await move(c.id, ["CLOSED", "OPEN"], "DECIDED", { verdict_json: JSON.stringify(v), verdict_hash: vHash, decided_at: new Date(nowMs).toISOString(), winner_tg: v.winner?.tg_id ?? null, last_error: null });
  return "decided";
}

/** Any entrant may dispute once within the window: a second CoinGecko path more than 5% off -> refund. */
export async function disputeContest(id: string, user: Party, nowMs = Date.now()): Promise<{ ok: boolean; reason?: string }> {
  const c = await getContest(id);
  if (!c || c.status !== "DECIDED") return { ok: false, reason: "Only a fresh result can be disputed." };
  const cfg = getRules(CURRENT_RULE_VERSION);
  if (nowMs > Date.parse(c.decided_at!) + cfg.dispute_window_min * 60000) return { ok: false, reason: "The dispute window has closed." };
  if (!(await get("SELECT 1 FROM contest_entries WHERE contest_id = ? AND tg_id = ?", id, user.tg_id))) return { ok: false, reason: "Only entrants can dispute." };
  const v = JSON.parse(c.verdict_json!) as ContestVerdict;
  if (v.outcome !== "WINNER") return { ok: false, reason: "A refund can't be disputed." };
  if (!await move(id, ["DECIDED"], "DISPUTED")) return { ok: false, reason: "Already disputed." };
  let res: DisputeResult;
  try {
    const t = contestTerms(c);
    const sp = await secondPath(cg(), t.token, floorMinute(isoToSec(t.deadline_utc)));
    for (const call of sp.calls) await addEvidence(id, "dispute", { kind: "fetch", title: "Second data path", ...call });
    res = checkDispute(v.price, floorMinute(isoToSec(t.deadline_utc)), sp.points, cfg);
  } catch (e) {
    logFailure("contest.dispute", id, e);
    res = { result: "UNAVAILABLE", detail: "Second data path not reachable. The result stands on the primary data." };
  }
  await addEvidence(id, "dispute", { kind: "compute", title: `Dispute result: ${res.result}`, detail: res.detail, numbers: res as never });
  await update(id, { dispute_json: JSON.stringify(res) });
  await finalizeContest(id, res);
  return { ok: true };
}

/** Commit the result on Solana, then pay the winner or refund the organizer. Idempotent. */
export async function finalizeContest(id: string, dispute?: DisputeResult): Promise<void> {
  const c = (await getContest(id))!;
  if (c.status === "DECIDED" || c.status === "DISPUTED") {
    const v = JSON.parse(c.verdict_json!) as ContestVerdict;
    const refund = v.outcome !== "WINNER" || dispute?.result === "NO_CONTEST";
    const fin = { outcome: refund ? "REFUND" : "PAY_WINNER", dispute: dispute ?? null, verdict_hash: c.verdict_hash };
    await move(id, ["DECIDED", "DISPUTED"], "FINAL", { final_json: JSON.stringify(fin), final_at: nowIso() });
    await addEvidence(id, "final", { kind: "decision", title: refund ? "Final: refund the organizer" : "Final: pay the winner", numbers: { final_hash: hashCanonical(fin) } });
  }
  await chainSettle(id);
}

async function chainSettle(id: string): Promise<void> {
  const c = (await getContest(id))!;
  const ch = chain();
  if (!ch || c.status !== "FINAL" || !c.organizer_wallet) return;
  const fin = JSON.parse(c.final_json!) as { outcome: "REFUND" | "PAY_WINNER" };
  try {
    if (!c.final_tx) {
      const acc = await readContest(ch.conn, id);
      if (acc && acc.status === 1) {
        // 1 = Open on chain, 2 = Final
        const sig = await ch.finalizeContest(id, c.verdict_hash!);
        await update(id, { final_tx: sig });
        await addEvidence(id, "final", { kind: "chain", title: "Result hash committed on Solana", detail: explorerTx(sig), numbers: { tx: sig } });
      }
    }
    const after = (await getContest(id))!;
    if (fin.outcome === "PAY_WINNER" && !after.pay_tx) {
      const v = JSON.parse(after.verdict_json!) as ContestVerdict;
      const sig = await ch.pay(id, new PublicKey(v.winner!.wallet), after.prize_lamports);
      await update(id, { pay_tx: sig });
      await addEvidence(id, "final", { kind: "chain", title: `Prize paid to the winner`, detail: explorerTx(sig), numbers: { tx: sig, lamports: after.prize_lamports } });
    }
    if (fin.outcome === "REFUND" && !after.refund_tx) {
      const sig = await ch.pay(id, new PublicKey(after.organizer_wallet!), after.prize_lamports);
      await update(id, { refund_tx: sig });
      await addEvidence(id, "final", { kind: "chain", title: "Prize refunded to the organizer", detail: explorerTx(sig), numbers: { tx: sig, lamports: after.prize_lamports } });
    }
  } catch (e) {
    logFailure("contest.chain", id, e);
    await update(id, { last_error: String(e instanceof Error ? e.message : e).slice(0, 300) });
  }
}

// ---------------- scheduler ----------------

export async function contestTick(nowMs = Date.now()): Promise<{ opened: string[]; closed: string[]; decided: string[]; finalized: string[] }> {
  const rep = { opened: [] as string[], closed: [] as string[], decided: [] as string[], finalized: [] as string[] };
  const byStatus = async (s: string) => (await all("SELECT * FROM contests WHERE status = ?", s)) as unknown as ContestRow[];
  for (const c of await byStatus("AWAITING_FUNDS")) {
    if (Date.parse(c.entries_close_utc) <= nowMs) {
      await move(c.id, ["AWAITING_FUNDS"], "EXPIRED");
      continue;
    }
    if (chain()) {
      try {
        const r = await confirmFunding(c.id, null);
        if (r.ok) rep.opened.push(c.id);
      } catch {
        /* not funded yet */
      }
    }
  }
  for (const c of await byStatus("OPEN")) if (Date.parse(c.entries_close_utc) <= nowMs && await move(c.id, ["OPEN"], "CLOSED")) rep.closed.push(c.id);
  for (const c of await byStatus("CLOSED")) {
    if (c.next_attempt_at && Date.parse(c.next_attempt_at) > nowMs) continue;
    if ((await settle(c, nowMs)) === "decided") rep.decided.push(c.id);
  }
  const win = getRules(CURRENT_RULE_VERSION).dispute_window_min * 60000;
  for (const c of await byStatus("DECIDED")) {
    const v = JSON.parse(c.verdict_json!) as ContestVerdict;
    // A refund has nothing to dispute; a winner waits out the window.
    if (v.outcome !== "WINNER" || Date.parse(c.decided_at!) + win <= nowMs) {
      await finalizeContest(c.id);
      rep.finalized.push(c.id);
    }
  }
  for (const c of await byStatus("FINAL")) if (!c.final_tx || (!c.pay_tx && !c.refund_tx)) await chainSettle(c.id);
  return rep;
}

export function contestSummary(c: ContestRow): string {
  const t = contestTerms(c);
  return `${t.title} · prize ${(c.prize_lamports / LAMPORTS_PER_SOL).toString()} SOL · entries close ${c.entries_close_utc.slice(0, 16).replace("T", " ")} UTC`;
}

export { fmtUsd, getEvidence };
