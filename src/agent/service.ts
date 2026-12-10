/**
 * Whistle agent: the challenge state machine. Telegram-independent so it can be tested
 * and driven by the bot, the web API or the evaluation harness.
 *
 * DRAFT -> CLARIFY -> OPEN -> LOCKED -> (RESOLVING) -> DECIDED -> [DISPUTED] -> FINAL
 */
import { logFailure, nowIso, all, get, run } from "../db";
import { CoinGecko, sqlCache } from "../core/coingecko";
import { findTokenCandidates, pickToken, selectPools, fetchSeries, secondPath, type TokenCandidate } from "../core/market";
import { CURRENT_RULE_VERSION, getRules } from "../core/rules";
import { DEFAULT_SOURCES, needsStart, termsHash, type Kind, type Terms, type TokenRef } from "../core/terms";
import { floorMinute, isoToSec, resolveTerms, type PoolSeries, type Verdict } from "../core/engine";
import { checkDispute } from "../core/dispute";
import { hashCanonical } from "../core/canonical";
import { narrateDispute, narrateVerdict } from "../core/narrate";
import { draftDeadline, evaluateDraft, evaluateWithDeadline, ruleParse, validateDeadline, type Draft, type QuestionKey } from "./draft";
import { llmExplain, llmParse } from "./llm";
import { normalizeTz, pad, localDate, addDays, zonedToUtc } from "./time";
import {
  addEvidence,
  clarify,
  getChallenge,
  getEvidence,
  groupTz,
  newId,
  terms as rowTerms,
  transition,
  updateChallenge,
  upsertUser,
  type ChallengeRow,
  type ClarifyState,
  type StoredFinal,
  type StoredVerdict,
} from "./store";
import { allowanceLeft, settlePoints } from "./points";
import { WhistleChain, OUTCOME_CODE, explorerTx } from "../solana/client";

let _cg: CoinGecko | null = null;
export function cg(): CoinGecko {
  if (!_cg) _cg = new CoinGecko({ cache: sqlCache({ get, run }) });
  return _cg;
}
export function setCoinGecko(c: CoinGecko): void {
  _cg = c;
}

let _chain: WhistleChain | null | undefined;
export function chain(): WhistleChain | null {
  if (_chain === undefined) _chain = WhistleChain.fromEnv();
  return _chain;
}
export function setChain(c: WhistleChain | null): void {
  _chain = c;
}

const DEFAULT_TZ = () => process.env.DEFAULT_TZ || "Asia/Jakarta";

export interface Party {
  tg_id: string;
  username: string | null;
}

export type DraftOutcome =
  | { kind: "rejected"; id: string; reason: string }
  | { kind: "question"; id: string; key: QuestionKey; text: string; options: Array<{ label: string; value: string }> }
  | { kind: "open"; id: string };

// ---------------- create & clarify ----------------

export async function createChallenge(chatId: string, user: Party, text: string, nowMs = Date.now()): Promise<DraftOutcome> {
  await upsertUser(user.tg_id, user.username);
  const id = newId();
  const gtz = await groupTz(chatId);
  const refTz = gtz ?? DEFAULT_TZ();
  const now = nowIso();
  (await run("INSERT INTO challenges (id, chat_id, status, source_text, challenger_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?)", id, chatId, "DRAFT", text.slice(0, 500), user.tg_id, now, now));

  let draft = ruleParse(text, nowMs, refTz);
  let parser = "rules";
  const ruleEval = evaluateDraft(draft, { ...baseCtx(nowMs, gtz), tokenAmbiguous: false, tokenFound: true });
  if (ruleEval.reject || ruleEval.missing.length > 0) {
    const llm = await llmParse(text, nowMs, refTz, id);
    if (llm) {
      const llmEval = evaluateDraft(llm, { ...baseCtx(nowMs, gtz), tokenAmbiguous: false, tokenFound: true });
      const better = !llmEval.reject && (ruleEval.reject || llmEval.missing.length < ruleEval.missing.length);
      if (better) {
        draft = llm;
        parser = "llm";
      }
    }
  }
  await addEvidence(id, "draft", { kind: "note", title: `Parsed the message (${parser === "llm" ? "LLM, structured output" : "rule parser"})`, numbers: draft as never });

  const state: ClarifyState = { draft, asked: [] };
  return await advance(id, chatId, state, nowMs);
}

function baseCtx(nowMs: number, gtz: string | null) {
  const r = getRules(CURRENT_RULE_VERSION);
  return { nowMs, groupTz: gtz, minLeadMin: r.min_lead_min, maxDurationDays: r.max_duration_days };
}

async function lookupToken(text: string): Promise<{ pick: ReturnType<typeof pickToken>; candidates: TokenCandidate[] }> {
  const { candidates } = await findTokenCandidates(cg(), text);
  return { pick: pickToken(candidates), candidates };
}

/** Re-evaluate the draft and either ask the next question, reject, or open the challenge. */
async function advance(id: string, chatId: string, st: ClarifyState, nowMs: number): Promise<DraftOutcome> {
  const d = st.draft;
  const gtz = st.tz ?? await groupTz(chatId);
  // Token lookups (once).
  let tokenFound = true;
  let otherFound: boolean | undefined;
  let tokenAmb = false;
  let otherAmb = false;
  try {
    if (d.is_challenge && d.token && !st.token && !st.token_options) {
      const { pick } = await lookupToken(d.token);
      if (pick.kind === "picked") st.token = pick.token;
      else if (pick.kind === "ask") st.token_options = pick.options;
      else tokenFound = false;
    }
    if (d.kind === "outperform" && d.other_token && !st.other_token && !st.other_token_options) {
      const { pick } = await lookupToken(d.other_token);
      if (pick.kind === "picked") st.other_token = pick.token;
      else if (pick.kind === "ask") st.other_token_options = pick.options;
      else otherFound = false;
      if (otherFound === undefined) otherFound = true;
    }
  } catch (e) {
    logFailure("lookup", id, e);
    return await reject(id, "CoinGecko data is not reachable right now. Please try again in a minute.");
  }
  tokenAmb = !st.token && !!st.token_options;
  otherAmb = d.kind === "outperform" && !st.other_token && !!st.other_token_options;

  const ev = evaluateWithDeadline(d, { ...baseCtx(nowMs, gtz), tokenAmbiguous: tokenAmb || otherAmb, tokenFound, otherTokenFound: otherFound });
  if (ev.reject) return await reject(id, ev.reject);
  const missing = ev.missing;
  if (missing.length > 0) {
    if (st.asked.length >= 3) return await reject(id, "Still unclear after 3 questions, so I can't referee this fairly. Try again with the token, price, day, time and time zone.");
    const key = missing[0]!;
    const q = questionFor(key, st, nowMs, gtz);
    st.pending = key;
    st.pending_options = q.options;
    st.asked.push(key);
    await updateChallenge(id, { status: "CLARIFY", clarify_json: JSON.stringify(st), draft_json: JSON.stringify(d) });
    return { kind: "question", id, key, text: q.text, options: q.options };
  }

  // Complete: build terms (pools are chosen at lock time).
  const dl = draftDeadline(d, nowMs, gtz ?? null);
  if (!dl) return await reject(id, "I couldn't work out the deadline.");
  const rules = getRules(CURRENT_RULE_VERSION);
  const bad = validateDeadline(dl.iso, nowMs, rules.min_lead_min, rules.max_duration_days);
  if (bad) return await reject(id, bad);
  const kind = toKind(d);
  const row = (await getChallenge(id))!;
  const t: Terms = {
    id,
    created_at_utc: row.created_at,
    challenger_tg: { tg_id: row.challenger_id, username: await userName(row.challenger_id) },
    opponent_tg: null,
    token: st.token!,
    metric: "price_usd",
    kind,
    ...(d.threshold && (kind === "above_at" || kind === "below_at" || kind === "touch_above" || kind === "touch_below") ? { threshold: d.threshold } : {}),
    ...(kind === "pct_change_by" ? { pct: d.pct! } : {}),
    ...(kind === "outperform" ? { other_token: st.other_token! } : {}),
    deadline_utc: dl.iso,
    tz_display: dl.tz,
    rule_version: CURRENT_RULE_VERSION,
    sources: DEFAULT_SOURCES,
    pools: [],
  };
  // Early check that the market can be refereed at all.
  try {
    const sel = await selectPools(cg(), t.token.mint, rules);
    if (sel.pools.length < rules.min_valid_pools) {
      return await reject(
        id,
        `Only ${sel.pools.length} reliable pool(s) for ${t.token.symbol} (need ${rules.min_valid_pools} with $${rules.min_liquidity_usd.toLocaleString("en-US")}+ liquidity paired with SOL/USDC/USDT). Too thin to referee fairly.`,
      );
    }
    if (t.other_token) {
      const sel2 = await selectPools(cg(), t.other_token.mint, rules);
      if (sel2.pools.length < rules.min_valid_pools) return await reject(id, `${t.other_token.symbol} has too few reliable pools to referee.`);
    }
  } catch (e) {
    logFailure("pools", id, e);
    return await reject(id, "CoinGecko data is not reachable right now. Please try again in a minute.");
  }
  await updateChallenge(id, {
    status: "OPEN",
    terms_json: JSON.stringify(t),
    draft_json: JSON.stringify(d),
    clarify_json: JSON.stringify(st),
    deadline_utc: dl.iso,
  });
  return { kind: "open", id };
}

function toKind(d: Draft): Kind {
  if (d.kind === "pct_change") return "pct_change_by";
  if (d.kind === "outperform") return "outperform";
  if (d.kind === "above") return d.mode === "anytime" ? "touch_above" : "above_at";
  return d.mode === "anytime" ? "touch_below" : "below_at";
}

async function userName(tgId: string): Promise<string | null> {
  const r = (await get("SELECT username FROM users WHERE tg_id = ?", tgId)) as { username: string | null } | undefined;
  return r?.username ?? null;
}

async function reject(id: string, reason: string): Promise<DraftOutcome> {
  await updateChallenge(id, { status: "REJECTED", last_error: reason });
  return { kind: "rejected", id, reason };
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function questionFor(key: QuestionKey, st: ClarifyState, nowMs: number, gtz: string | null): { text: string; options: Array<{ label: string; value: string }> } {
  const d = st.draft;
  const id = d.lang === "id";
  switch (key) {
    case "token": {
      const opts = (!st.token ? st.token_options : st.other_token_options) ?? [];
      const which = !st.token ? d.token : d.other_token;
      return {
        text: id ? `${which} yang mana?` : `Which ${which}?`,
        options: opts.map((o) => ({
          label: `${o.name} · ${o.mint.slice(0, 4)}…${o.mint.slice(-4)} · $${compact(o.liquidity_usd)} liq${o.listed ? "" : " · unlisted"}`,
          value: o.mint,
        })),
      };
    }
    case "tz":
      return {
        text: id ? "Zona waktu yang mana?" : "Which time zone?",
        options: ["WIB", "WITA", "WIT", "UTC", "SGT"].map((z) => ({ label: z, value: z })),
      };
    case "time":
      return {
        text: id ? `Jam berapa pada ${d.date}?` : `What time on ${d.date}?`,
        options: ["09:00", "12:00", "17:00", "20:00", "23:59"].map((t) => ({ label: t, value: t })),
      };
    case "date": {
      const tz = normalizeTz(d.tz) ?? gtz ?? DEFAULT_TZ();
      const today = localDate(nowMs, tz);
      const opts: Array<{ label: string; value: string }> = [];
      // next Friday 20:00, next Sunday 23:59, in 7 days same time
      for (const [dow, time] of [
        [5, "20:00"],
        [0, "23:59"],
      ] as const) {
        let delta = (dow - today.dow + 7) % 7;
        if (delta === 0 || /next week|minggu depan/i.test(JSON.stringify(d))) delta += 7;
        const dt = addDays(today.y, today.m, today.d, delta);
        const ds = `${dt.y}-${pad(dt.m)}-${pad(dt.d)}`;
        opts.push({ label: `${WEEKDAY[dow]} ${dt.d}/${dt.m} ${time}`, value: `${ds}T${time}` });
      }
      const in7 = addDays(today.y, today.m, today.d, 7);
      opts.push({ label: `${WEEKDAY[(today.dow + 7) % 7]} ${in7.d}/${in7.m} ${pad(today.h)}:00`, value: `${in7.y}-${pad(in7.m)}-${pad(in7.d)}T${pad(today.h)}:00` });
      return { text: id ? "Deadline-nya kapan tepatnya?" : "When exactly is the deadline?", options: opts };
    }
    case "mode":
      return {
        text: id
          ? `"${d.kind === "above" ? "Di atas" : "Di bawah"} $${d.threshold}" artinya:`
          : `"${d.kind === "above" ? "Above" : "Below"} $${d.threshold}" means:`,
        options: [
          { label: id ? "Tepat saat deadline" : "At the deadline", value: "at" },
          { label: id ? "Kapan saja sebelum deadline" : "Any time before the deadline", value: "anytime" },
        ],
      };
  }
}

function compact(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(1) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(0) + "k";
  return n.toFixed(0);
}

export async function answerQuestion(id: string, user: Party, key: QuestionKey, value: string, nowMs = Date.now()): Promise<DraftOutcome | { kind: "ignored"; reason: string }> {
  const row = await getChallenge(id);
  if (!row || row.status !== "CLARIFY") return { kind: "ignored", reason: "This question is closed." };
  if (row.challenger_id !== user.tg_id) return { kind: "ignored", reason: "Only the challenger can answer." };
  const st = clarify(row)!;
  if (st.pending !== key) return { kind: "ignored", reason: "That question was already answered." };
  const d = st.draft;
  switch (key) {
    case "token": {
      if (!st.token) {
        const o = st.token_options?.find((x) => x.mint === value);
        if (!o) return { kind: "ignored", reason: "Unknown option." };
        st.token = { mint: o.mint, symbol: o.symbol, name: o.name, coingecko_id: o.coingecko_id ?? null };
      } else {
        const o = st.other_token_options?.find((x) => x.mint === value);
        if (!o) return { kind: "ignored", reason: "Unknown option." };
        st.other_token = { mint: o.mint, symbol: o.symbol, name: o.name, coingecko_id: o.coingecko_id ?? null };
      }
      break;
    }
    case "tz":
      d.tz = value;
      break;
    case "time":
      d.time = value;
      break;
    case "date": {
      const [ds, ts] = value.split("T");
      d.date = ds!;
      d.time = ts!;
      d.date_vague = false;
      break;
    }
    case "mode":
      d.mode = value === "anytime" ? "anytime" : "at";
      break;
  }
  st.pending = undefined;
  return await advance(id, row.chat_id, st, nowMs);
}

// ---------------- open -> locked ----------------

export async function setPoints(id: string, user: Party, points: number): Promise<{ ok: boolean; reason?: string }> {
  const row = await getChallenge(id);
  if (!row || row.status !== "OPEN") return { ok: false, reason: "This challenge is not open." };
  if (row.challenger_id !== user.tg_id) return { ok: false, reason: "Only the challenger sets the points." };
  if (points > await allowanceLeft(user.tg_id, row.chat_id) + row.points) return { ok: false, reason: "Not enough free points left this week." };
  await updateChallenge(id, { points });
  return { ok: true };
}

export async function cancel(id: string, user: Party): Promise<{ ok: boolean; reason?: string }> {
  const row = await getChallenge(id);
  if (!row) return { ok: false, reason: "Not found." };
  if (row.challenger_id !== user.tg_id) return { ok: false, reason: "Only the challenger can cancel." };
  return await transition(id, ["DRAFT", "CLARIFY", "OPEN"], "CANCELLED") ? { ok: true } : { ok: false, reason: "Too late to cancel: the rules are locked." };
}

/** The opponent takes the other side: pools are fixed, terms hashed and committed on Solana. */
export async function accept(id: string, user: Party, nowMs = Date.now()): Promise<{ ok: boolean; reason?: string }> {
  await upsertUser(user.tg_id, user.username);
  const row = await getChallenge(id);
  if (!row || row.status !== "OPEN") return { ok: false, reason: "This challenge is not open." };
  if (row.challenger_id === user.tg_id) return { ok: false, reason: "You can't take the other side of your own challenge." };
  if (await allowanceLeft(user.tg_id, row.chat_id) < row.points) return { ok: false, reason: "You don't have enough free points left this week." };
  if (await allowanceLeft(row.challenger_id, row.chat_id) < 0) return { ok: false, reason: "The challenger is out of points this week." };
  const t = rowTerms(row)!;
  const rules = getRules(t.rule_version);
  if (Date.parse(t.deadline_utc) < nowMs + rules.min_lead_min * 60000) {
    await transition(id, ["OPEN"], "EXPIRED");
    return { ok: false, reason: "Too close to the deadline to lock fairly." };
  }
  // claim the row so two people can't accept at once
  if (!await transition(id, ["OPEN"], "LOCKED", { opponent_id: user.tg_id })) return { ok: false, reason: "Someone else already took it." };
  try {
    const sel = await selectPools(cg(), t.token.mint, rules);
    await addEvidence(id, "lock", {
      kind: "compute",
      title: `Chose ${sel.pools.length} pools for ${t.token.symbol} at lock time`,
      numbers: { reference_price: sel.reference_price, considered: sel.considered.slice(0, 12) } as never,
      detail: "Pools must pair the token with SOL, USDC or USDT, hold at least the rule's liquidity floor and price the token within the sanity band of CoinGecko's aggregated onchain price. Highest 24h volume first.",
    });
    for (const c of sel.calls) await addEvidence(id, "lock", { kind: "fetch", title: "CoinGecko call", ...c });
    if (sel.pools.length < rules.min_valid_pools) {
      await transition(id, ["LOCKED"], "CANCELLED", { last_error: "not enough reliable pools at lock" });
      return { ok: false, reason: "Not enough reliable pools at lock time. Cancelled, no points used." };
    }
    t.pools = sel.pools;
    if (t.other_token) {
      const sel2 = await selectPools(cg(), t.other_token.mint, rules);
      for (const c of sel2.calls) await addEvidence(id, "lock", { kind: "fetch", title: "CoinGecko call", ...c });
      if (sel2.pools.length < rules.min_valid_pools) {
        await transition(id, ["LOCKED"], "CANCELLED", { last_error: "not enough reliable pools for other token" });
        return { ok: false, reason: `Not enough reliable pools for ${t.other_token.symbol}. Cancelled.` };
      }
      t.other_pools = sel2.pools;
    }
  } catch (e) {
    await transition(id, ["LOCKED"], "OPEN", { opponent_id: null });
    logFailure("lock.pools", id, e);
    return { ok: false, reason: "CoinGecko data is not reachable right now. Try again in a minute." };
  }
  t.opponent_tg = { tg_id: user.tg_id, username: user.username };
  if (needsStart(t.kind)) {
    // Measured period starts at the first full minute after lock.
    t.start_utc = new Date(Math.ceil((nowMs + 1) / 60000) * 60000).toISOString();
  }
  const hash = termsHash(t);
  await updateChallenge(id, { terms_json: JSON.stringify(t), terms_hash: hash, locked_at: nowIso() });
  await addEvidence(id, "lock", { kind: "compute", title: "Rules locked", detail: "SHA-256 of the canonical rules JSON (sorted keys, no whitespace).", numbers: { terms_hash: hash } });
  await chainLock(id);
  return { ok: true };
}

async function chainLock(id: string): Promise<void> {
  const row = (await getChallenge(id))!;
  const c = chain();
  if (!c || row.lock_tx || !row.terms_hash) return;
  try {
    const sig = await c.lock(id, row.terms_hash, Math.floor(Date.parse(row.deadline_utc!) / 1000));
    await updateChallenge(id, { lock_tx: sig });
    await addEvidence(id, "lock", { kind: "chain", title: "Rules hash committed on Solana", detail: explorerTx(sig), numbers: { tx: sig } });
  } catch (e) {
    logFailure("chain.lock", id, e);
  }
}

// ---------------- resolution ----------------

function windowRange(t: Terms, at: number, cfg = getRules(t.rule_version)): { from: number; to: number } {
  return { from: at - (cfg.window_min + cfg.max_staleness_min + 2) * 60, to: at };
}

async function loadSeries(t: Terms, id: string, which: "primary" | "other"): Promise<{ series: PoolSeries[]; errors: string[] }> {
  const cfg = getRules(t.rule_version);
  const pools = which === "primary" ? t.pools : t.other_pools ?? [];
  const mint = which === "primary" ? t.token.mint : t.other_token!.mint;
  const D = floorMinute(isoToSec(t.deadline_utc));
  const ranges: Array<{ from: number; to: number }> = [];
  if (t.kind === "touch_above" || t.kind === "touch_below") {
    const S = floorMinute(isoToSec(t.start_utc!));
    ranges.push({ from: S - (cfg.max_staleness_min + 2) * 60, to: D });
  } else {
    if (t.start_utc) ranges.push(windowRange(t, floorMinute(isoToSec(t.start_utc))));
    ranges.push(windowRange(t, D));
  }
  const merged: PoolSeries[] = pools.map((p) => ({ pool: p, candles: [] }));
  const errors: string[] = [];
  for (const r of ranges) {
    const res = await fetchSeries(cg(), pools, mint, r.from, r.to);
    for (const c of res.calls) await addEvidence(id, "resolve", { kind: "fetch", title: `Minute candles (${which})`, ...c });
    errors.push(...res.errors);
    res.series.forEach((s, i) => {
      if (s.candles === null) merged[i]!.candles = null;
      else if (merged[i]!.candles) merged[i]!.candles!.push(...s.candles);
    });
  }
  for (const s of merged) if (s.candles) s.candles.sort((a, b) => a[0] - b[0]);
  return { series: merged, errors };
}

/** Run the resolution for one locked challenge. Retries are scheduled by the caller (tick). */
export async function resolveChallenge(id: string, nowMs = Date.now()): Promise<"decided" | "retry" | "skip"> {
  const row = await getChallenge(id);
  if (!row || (row.status !== "LOCKED" && row.status !== "RESOLVING")) return "skip";
  const t = rowTerms(row)!;
  const cfg = getRules(t.rule_version);
  const D = floorMinute(isoToSec(t.deadline_utc));
  if (nowMs / 1000 < D + cfg.settle_delay_min * 60) return "skip";
  await transition(id, ["LOCKED"], "RESOLVING");

  let primary: PoolSeries[];
  let other: PoolSeries[] | undefined;
  try {
    const p = await loadSeries(t, id, "primary");
    primary = p.series;
    let errs = p.errors;
    if (t.kind === "outperform") {
      const o = await loadSeries(t, id, "other");
      other = o.series;
      errs = errs.concat(o.errors);
    }
    const allFailed = primary.every((s) => s.candles === null) || (other && other.every((s) => s.candles === null));
    if ((errs.length > 0 || allFailed) && row.attempts + 1 < cfg.fetch_attempts) {
      const next = new Date(nowMs + (cfg.fetch_span_min / cfg.fetch_attempts) * 60000).toISOString();
      await updateChallenge(id, { attempts: row.attempts + 1, next_attempt_at: next, last_error: errs.join("; ").slice(0, 400) });
      await addEvidence(id, "resolve", { kind: "note", title: `Data fetch incomplete, retry ${row.attempts + 1} of ${cfg.fetch_attempts - 1} scheduled`, detail: errs.join("; ").slice(0, 400) });
      return "retry";
    }
  } catch (e) {
    logFailure("resolve", id, e);
    if (row.attempts + 1 < cfg.fetch_attempts) {
      await updateChallenge(id, { attempts: row.attempts + 1, next_attempt_at: new Date(nowMs + 10 * 60000).toISOString(), last_error: String(e) });
      return "retry";
    }
    primary = t.pools.map((p) => ({ pool: p, candles: null }));
  }

  const verdict = resolveTerms({ terms: t, primary, other }, cfg);
  await recordComputeSteps(id, t, verdict, primary);
  const facts = verdictFacts(t, verdict);
  const text = narrateVerdict(t, verdict);
  const lang = (JSON.parse(row.draft_json ?? "{}") as Partial<Draft>).lang ?? "en";
  const llm = await llmExplain(facts, lang, id);
  const stored: StoredVerdict = {
    verdict,
    text,
    llm_text: llm?.text ?? null,
    llm_guard: llm?.guard ?? null,
    explanation_source: llm?.guard.ok ? "llm" : "template",
  };
  if (llm) {
    await addEvidence(id, "resolve", {
      kind: "note",
      title: llm.guard.ok ? "LLM explanation passed the number check" : "LLM explanation rejected by the number check; using the template",
      detail: llm.guard.ok ? undefined : `Numbers not in evidence: ${llm.guard.unknown.join(", ")}`,
    });
  }
  const evidenceDigest = hashCanonical((await getEvidence(id)).map((e) => ({ ...e, t: undefined })));
  const vHash = hashCanonical({ challenge_id: id, terms_hash: row.terms_hash, outcome: verdict.outcome, numbers: verdict.numbers, evidence: evidenceDigest });
  await addEvidence(id, "resolve", { kind: "decision", title: `Verdict: ${verdict.outcome.replace("_", " ")}`, numbers: { verdict_hash: vHash, evidence_digest: evidenceDigest } });
  await transition(id, ["RESOLVING", "LOCKED"], "DECIDED", { verdict_json: JSON.stringify(stored), verdict_hash: vHash, decided_at: new Date(nowMs).toISOString(), last_error: null });
  await chainDecide(id);
  return "decided";
}

async function recordComputeSteps(id: string, t: Terms, v: Verdict, primary: PoolSeries[]): Promise<void> {
  const pp = async (p: Verdict["end"], label: string) => {
    if (!p) return;
    await addEvidence(id, "resolve", {
      kind: "compute",
      title: `${label}: per-pool median of the ${p.pools[0]?.slots.length ?? 5} one-minute closes before ${new Date(p.at * 1000).toISOString().slice(0, 16)}Z`,
      numbers: {
        at: p.at,
        price: p.p ?? null,
        spread_pct: p.spread_pct ?? null,
        valid_pools: p.valid_pools,
        pools: p.pools.map((r) => ({
          pool: r.pool,
          name: r.name,
          dex: r.dex,
          valid: r.valid,
          invalid_reason: r.invalid_reason ?? null,
          p_pool: r.p_pool ?? null,
          candles_in_window: r.candles_in_window,
          last_trade_t: r.last_trade_t ?? null,
          slots: r.slots,
          spike: r.spike ?? null,
        })),
      } as never,
    });
  };
  await pp(v.start, "Start price");
  await pp(v.end, "Deadline price");
  await pp(v.other_start, `${t.other_token?.symbol ?? "Other"} start price`);
  await pp(v.other_end, `${t.other_token?.symbol ?? "Other"} deadline price`);
  if (v.touch) {
    await addEvidence(id, "resolve", { kind: "compute", title: "Minute-by-minute scan across pools", numbers: v.touch as never });
  }
  // Chart data for the proof page: last 60 minutes of candles per pool.
  const D = floorMinute(isoToSec(t.deadline_utc));
  await addEvidence(id, "resolve", {
    kind: "note",
    title: "Chart data",
    numbers: {
      chart: primary.map((s) => ({ pool: s.pool.address, name: s.pool.name, candles: (s.candles ?? []).filter((c) => c[0] >= D - 3600 && c[0] < D).map((c) => [c[0], c[4]]) })),
    } as never,
  });
}

export function verdictFacts(t: Terms, v: Verdict): Record<string, unknown> {
  return {
    token: t.token.symbol,
    claim_kind: t.kind,
    threshold_usd: t.threshold ?? null,
    pct_target: t.pct ?? null,
    outcome: v.outcome,
    claim_held: v.claim_true ?? null,
    no_contest_reason: v.no_contest?.detail ?? null,
    numbers: v.numbers,
    rule_version: t.rule_version,
  };
}

async function chainDecide(id: string): Promise<void> {
  const row = (await getChallenge(id))!;
  const c = chain();
  if (!c || row.decide_tx || !row.verdict_hash || !row.lock_tx) return;
  const v = JSON.parse(row.verdict_json!) as StoredVerdict;
  try {
    const sig = await c.decide(id, row.verdict_hash, OUTCOME_CODE[v.verdict.outcome]);
    await updateChallenge(id, { decide_tx: sig });
    await addEvidence(id, "resolve", { kind: "chain", title: "Verdict hash committed on Solana", detail: explorerTx(sig), numbers: { tx: sig } });
  } catch (e) {
    logFailure("chain.decide", id, e);
  }
}

// ---------------- dispute & final ----------------

export async function dispute(id: string, user: Party, nowMs = Date.now()): Promise<{ ok: boolean; reason?: string }> {
  const row = await getChallenge(id);
  if (!row || row.status !== "DECIDED") return { ok: false, reason: "Only a fresh verdict can be disputed." };
  const t = rowTerms(row)!;
  const cfg = getRules(t.rule_version);
  if (nowMs > Date.parse(row.decided_at!) + cfg.dispute_window_min * 60000) return { ok: false, reason: "The dispute window has closed." };
  const v = (JSON.parse(row.verdict_json!) as StoredVerdict).verdict;
  const loser = v.outcome === "WIN_A" ? row.opponent_id : v.outcome === "WIN_B" ? row.challenger_id : null;
  if (!loser) return { ok: false, reason: "A no-contest verdict can't be disputed." };
  if (user.tg_id !== loser) return { ok: false, reason: "Only the side that lost can dispute." };
  if (!await transition(id, ["DECIDED"], "DISPUTED")) return { ok: false, reason: "Already disputed." };
  await runDispute(id);
  return { ok: true };
}

async function runDispute(id: string): Promise<void> {
  const row = (await getChallenge(id))!;
  const t = rowTerms(row)!;
  const cfg = getRules(t.rule_version);
  const v = (JSON.parse(row.verdict_json!) as StoredVerdict).verdict;
  const D = floorMinute(isoToSec(t.deadline_utc));
  await addEvidence(id, "dispute", { kind: "note", title: "Dispute opened by the losing side", detail: "Checking the verdict against a second CoinGecko data path." });
  let result;
  try {
    const sp = await secondPath(cg(), t.token, D);
    for (const c of sp.calls) await addEvidence(id, "dispute", { kind: "fetch", title: "Second data path", ...c });
    // pct/outperform kinds: compare the deadline price of the main token (the number the verdict hinges on most)
    const primaryPrice = v.end?.p;
    result = checkDispute(v.outcome === "NO_CONTEST" ? undefined : primaryPrice, D, sp.points, cfg);
  } catch (e) {
    logFailure("dispute", id, e);
    result = { result: "UNAVAILABLE" as const, detail: "Second data path not reachable. The verdict stands on the primary data." };
  }
  await addEvidence(id, "dispute", { kind: "compute", title: `Dispute result: ${result.result}`, detail: result.detail, numbers: result as never });
  await finalize(id, result.result === "NO_CONTEST" ? "NO_CONTEST" : v.outcome, result);
}

export async function finalize(id: string, outcome: Verdict["outcome"], disputeResult?: Awaited<ReturnType<typeof checkDispute>>): Promise<void> {
  const row = (await getChallenge(id))!;
  const text = disputeResult ? narrateDispute(disputeResult) : "Dispute window closed with no dispute. Verdict is final.";
  const fin: StoredFinal = { outcome, dispute: disputeResult, text };
  const fHash = hashCanonical({ challenge_id: id, verdict_hash: row.verdict_hash, outcome, dispute: disputeResult ?? null });
  if (!await transition(id, ["DECIDED", "DISPUTED"], "FINAL", { final_json: JSON.stringify(fin), final_hash: fHash, final_at: nowIso(), dispute_json: disputeResult ? JSON.stringify(disputeResult) : null })) return;
  await settlePoints(row.chat_id, id, outcome, row.challenger_id, row.opponent_id!, row.points);
  await addEvidence(id, "final", { kind: "decision", title: `Final: ${outcome.replace("_", " ")}`, numbers: { final_hash: fHash, points: row.points } });
  await chainFinal(id);
}

async function chainFinal(id: string): Promise<void> {
  const row = (await getChallenge(id))!;
  const c = chain();
  if (!c || row.final_tx || !row.final_hash || !row.decide_tx) return;
  const f = JSON.parse(row.final_json!) as StoredFinal;
  try {
    const sig = await c.finalize(id, row.final_hash, OUTCOME_CODE[f.outcome]);
    await updateChallenge(id, { final_tx: sig });
    await addEvidence(id, "final", { kind: "chain", title: "Final verdict hash committed on Solana", detail: explorerTx(sig), numbers: { tx: sig } });
  } catch (e) {
    logFailure("chain.final", id, e);
  }
}

// ---------------- scheduler tick ----------------

export interface TickReport {
  decided: string[];
  finalized: string[];
  expired: string[];
  retried: string[];
}

/** One pass of the autonomous loop. Safe to run repeatedly and after restarts (state lives in SQLite). */
export async function tick(nowMs = Date.now()): Promise<TickReport> {
  const rep: TickReport = { decided: [], finalized: [], expired: [], retried: [] };
  // 1. open challenges nobody took before the deadline
  const open = (await all("SELECT id, deadline_utc FROM challenges WHERE status = 'OPEN'")) as Array<{ id: string; deadline_utc: string }>;
  for (const r of open) {
    if (Date.parse(r.deadline_utc) - getRules(CURRENT_RULE_VERSION).min_lead_min * 60000 <= nowMs && await transition(r.id, ["OPEN"], "EXPIRED")) rep.expired.push(r.id);
  }
  // 2. pending chain writes (retry)
  for (const r of (await all("SELECT id FROM challenges WHERE status IN ('LOCKED','RESOLVING') AND lock_tx IS NULL AND terms_hash IS NOT NULL")) as Array<{ id: string }>) await chainLock(r.id);
  for (const r of (await all("SELECT id FROM challenges WHERE status IN ('DECIDED','DISPUTED','FINAL') AND decide_tx IS NULL AND lock_tx IS NOT NULL")) as Array<{ id: string }>) await chainDecide(r.id);
  for (const r of (await all("SELECT id FROM challenges WHERE status = 'FINAL' AND final_tx IS NULL AND decide_tx IS NOT NULL")) as Array<{ id: string }>) await chainFinal(r.id);
  // 3. due resolutions
  const due = (await all("SELECT id, deadline_utc, next_attempt_at FROM challenges WHERE status IN ('LOCKED','RESOLVING') ORDER BY deadline_utc")) as Array<{ id: string; deadline_utc: string; next_attempt_at: string | null }>;
  for (const r of due) {
    if (r.next_attempt_at && Date.parse(r.next_attempt_at) > nowMs) continue;
    const res = await resolveChallenge(r.id, nowMs);
    if (res === "decided") rep.decided.push(r.id);
    if (res === "retry") rep.retried.push(r.id);
  }
  // 4. dispute windows that closed
  const decided = (await all("SELECT id, decided_at, terms_json FROM challenges WHERE status = 'DECIDED'")) as Array<{ id: string; decided_at: string; terms_json: string }>;
  for (const r of decided) {
    const t = JSON.parse(r.terms_json) as Terms;
    if (Date.parse(r.decided_at) + getRules(t.rule_version).dispute_window_min * 60000 <= nowMs) {
      const row = (await getChallenge(r.id))!;
      const v = (JSON.parse(row.verdict_json!) as StoredVerdict).verdict;
      await finalize(r.id, v.outcome);
      rep.finalized.push(r.id);
    }
  }
  // 5. disputes left half-done by a crash
  for (const r of (await all("SELECT id FROM challenges WHERE status = 'DISPUTED' AND updated_at < ?", new Date(nowMs - 120000).toISOString())) as Array<{ id: string }>) {
    await runDispute(r.id);
    rep.finalized.push(r.id);
  }
  return rep;
}

export async function statusCounts(): Promise<Record<string, number>> {
  const rows = (await all("SELECT status, COUNT(*) AS n FROM challenges GROUP BY status")) as Array<{ status: string; n: number }>;
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

export type { ChallengeRow, TokenRef };
export { zonedToUtc };

/** Answer the pending question by button index (Telegram callback data is limited to 64 bytes). */
export async function answerByIndex(id: string, user: Party, idx: number, nowMs = Date.now()) {
  const row = await getChallenge(id);
  if (!row || row.status !== "CLARIFY") return { kind: "ignored" as const, reason: "This question is closed." };
  const st = clarify(row)!;
  const opt = st.pending_options?.[idx];
  if (!st.pending || !opt) return { kind: "ignored" as const, reason: "Unknown option." };
  return await answerQuestion(id, user, st.pending as QuestionKey, opt.value, nowMs);
}
