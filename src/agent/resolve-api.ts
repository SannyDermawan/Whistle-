/**
 * Resolution as a service: the same rule-v1 engine the bot uses, callable without a Telegram
 * challenge. Powers POST /api/resolve and the MCP server's `resolve` tool.
 */
import { z } from "zod";
import { nowIso, get, run } from "../db";
import { findTokenCandidates, pickToken, selectPools, fetchSeries } from "../core/market";
import { CURRENT_RULE_VERSION, getRules } from "../core/rules";
import { DEFAULT_SOURCES, Kind, needsStart, termsHash, type Terms, type TokenRef } from "../core/terms";
import { floorMinute, isoToSec, resolveTerms, type PoolSeries, type Verdict } from "../core/engine";
import { narrateVerdict, ATTRIBUTION } from "../core/narrate";
import { hashCanonical } from "../core/canonical";
import type { CallRecord } from "../core/coingecko";
import { cg } from "./service";

export const ResolveRequest = z.object({
  token: z.string().min(1).describe("Symbol (e.g. BONK) or Solana mint address"),
  kind: Kind,
  threshold: z.string().regex(/^\d+(\.\d+)?$/).optional(),
  pct: z.string().regex(/^-?\d+(\.\d+)?$/).optional(),
  other_token: z.string().optional(),
  start_utc: z.string().datetime().optional(),
  deadline_utc: z.string().datetime(),
  rule_version: z.string().optional(),
});
export type ResolveRequest = z.infer<typeof ResolveRequest>;

export interface ResolveResponse {
  verdict_id: string;
  rule_version: string;
  terms: Terms;
  terms_hash: string;
  outcome: Verdict["outcome"];
  claim_held: boolean | null;
  no_contest: Verdict["no_contest"] | null;
  numbers: Verdict["numbers"];
  explanation: string;
  verdict_hash: string;
  evidence: CallRecord[];
  attribution: string;
  caveat: string;
}

export class ResolveError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

async function resolveToken(q: string): Promise<TokenRef> {
  const { candidates } = await findTokenCandidates(cg(), q);
  const pick = pickToken(candidates);
  if (pick.kind === "picked") return pick.token;
  if (pick.kind === "ask")
    throw new ResolveError(`"${q}" is ambiguous. Pass a mint address. Candidates: ${pick.options.map((o) => `${o.name} ${o.mint}`).join("; ")}`);
  throw new ResolveError(`No Solana token found for "${q}".`);
}

export async function resolveRequest(req: ResolveRequest, nowMs = Date.now()): Promise<ResolveResponse> {
  const version = req.rule_version ?? CURRENT_RULE_VERSION;
  const cfg = getRules(version);
  const D = floorMinute(isoToSec(req.deadline_utc));
  if (nowMs / 1000 < D + cfg.settle_delay_min * 60) throw new ResolveError(`Deadline not settled yet. Try after ${new Date((D + cfg.settle_delay_min * 60) * 1000).toISOString()}.`, 425);
  if (["above_at", "below_at", "touch_above", "touch_below"].includes(req.kind) && !req.threshold) throw new ResolveError("threshold is required for this kind.");
  if (req.kind === "pct_change_by" && !req.pct) throw new ResolveError("pct is required for pct_change_by.");
  if (req.kind === "outperform" && !req.other_token) throw new ResolveError("other_token is required for outperform.");
  if (needsStart(req.kind) && !req.start_utc) throw new ResolveError("start_utc is required for this kind.");

  const token = await resolveToken(req.token);
  const other = req.other_token ? await resolveToken(req.other_token) : undefined;
  const evidence: CallRecord[] = [];
  const sel = await selectPools(cg(), token.mint, cfg);
  evidence.push(...sel.calls);
  const sel2 = other ? await selectPools(cg(), other.mint, cfg) : undefined;
  if (sel2) evidence.push(...sel2.calls);

  const t: Terms = {
    id: "api",
    created_at_utc: nowIso(),
    challenger_tg: { tg_id: "api", username: null },
    opponent_tg: null,
    token,
    metric: "price_usd",
    kind: req.kind,
    ...(req.threshold ? { threshold: req.threshold } : {}),
    ...(req.pct ? { pct: req.pct } : {}),
    ...(other ? { other_token: other, other_pools: sel2!.pools } : {}),
    ...(req.start_utc ? { start_utc: req.start_utc } : {}),
    deadline_utc: new Date(D * 1000).toISOString(),
    tz_display: "UTC",
    rule_version: version,
    sources: DEFAULT_SOURCES,
    pools: sel.pools,
  };

  const load = async (pools: Terms["pools"], mint: string): Promise<PoolSeries[]> => {
    const ranges: Array<[number, number]> = [];
    const pad = (cfg.max_staleness_min + cfg.window_min + 2) * 60;
    if (t.kind === "touch_above" || t.kind === "touch_below") ranges.push([floorMinute(isoToSec(t.start_utc!)) - pad, D]);
    else {
      if (t.start_utc) ranges.push([floorMinute(isoToSec(t.start_utc)) - pad, floorMinute(isoToSec(t.start_utc))]);
      ranges.push([D - pad, D]);
    }
    const merged: PoolSeries[] = pools.map((p) => ({ pool: p, candles: [] }));
    for (const [from, to] of ranges) {
      const r = await fetchSeries(cg(), pools, mint, from, to);
      evidence.push(...r.calls);
      r.series.forEach((s, i) => {
        if (s.candles === null) merged[i]!.candles = null;
        else merged[i]!.candles?.push(...s.candles);
      });
    }
    for (const s of merged) s.candles?.sort((a, b) => a[0] - b[0]);
    return merged;
  };

  const primary = await load(t.pools, token.mint);
  const otherSeries = other ? await load(t.other_pools!, other.mint) : undefined;
  const v = resolveTerms({ terms: t, primary, other: otherSeries }, cfg);
  const tHash = termsHash(t);
  const vHash = hashCanonical({ terms_hash: tHash, outcome: v.outcome, numbers: v.numbers });
  const verdictId = vHash.slice(0, 16);
  const res: ResolveResponse = {
    verdict_id: verdictId,
    rule_version: version,
    terms: t,
    terms_hash: tHash,
    outcome: v.outcome,
    claim_held: v.claim_true ?? null,
    no_contest: v.no_contest ?? null,
    numbers: v.numbers,
    explanation: narrateVerdict(t, v),
    verdict_hash: vHash,
    evidence,
    attribution: ATTRIBUTION,
    caveat:
      "Pools are chosen with today's liquidity data, so a verdict for a long-past deadline can differ from one locked at the time. Bot challenges lock pools when the second side accepts.",
  };
  (await run("INSERT INTO api_calls (verdict_id, request_json, verdict_json, created_at) VALUES (?,?,?,?)", verdictId, JSON.stringify(req), JSON.stringify(res), nowIso()));
  return res;
}

export async function getApiVerdict(verdictId: string): Promise<ResolveResponse | null> {
  const r = (await get("SELECT verdict_json FROM api_calls WHERE verdict_id = ? ORDER BY id DESC LIMIT 1", verdictId)) as { verdict_json: string } | undefined;
  return r ? (JSON.parse(r.verdict_json) as ResolveResponse) : null;
}
