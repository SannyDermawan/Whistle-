/**
 * Whistle evaluation, one command: `npm run eval`. Offline and deterministic (fixtures are committed).
 *   A. 30 historical challenges on real CoinGecko data, labelled from an independent CoinGecko path
 *   B. 20 ambiguous sentences: does Whistle ask the right questions (or refuse)?
 *   C. 5 manipulation cases: fake pools, wicks, pushed pools, thin pools, stale pools
 *   D. Number guard: an explanation with an invented number must be rejected
 * Writes eval/results.json. docs/EVAL.md discusses the results, failures included.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { getRules } from "../src/core/rules";
import { resolveTerms, type PoolSeries, type Verdict } from "../src/core/engine";
import { choosePools } from "../src/core/market";
import { guardExplanation } from "../src/core/explain";
import { evaluateWithDeadline, ruleParse } from "../src/agent/draft";
import type { PoolRef, Terms } from "../src/core/terms";
import { DEFAULT_SOURCES } from "../src/core/terms";
import { AMBIGUOUS, NOW_ISO, M1_POOLS, M1_REF, M4_POOLS, M4_REF, SOL, MD, m2, m3, m5, type SeriesSpec } from "./cases";
import type { HistCase } from "./build-historical";

const cfg = getRules("v1");
const results: Record<string, unknown> = { rule_version: cfg.version, ran_at: new Date().toISOString() };
const line = (s = "") => console.log(s);

function baseTerms(over: Partial<Terms>): Terms {
  return {
    id: "eval",
    created_at_utc: "2026-12-01T00:00:00.000Z",
    challenger_tg: { tg_id: "a", username: "a" },
    opponent_tg: { tg_id: "b", username: "b" },
    token: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk", coingecko_id: "bonk" },
    metric: "price_usd",
    kind: "above_at",
    threshold: "0.000002",
    deadline_utc: new Date(MD * 1000).toISOString(),
    tz_display: "Asia/Jakarta",
    rule_version: "v1",
    sources: DEFAULT_SOURCES,
    pools: [],
    ...over,
  };
}

function poolRef(address: string, liq = 500_000): PoolRef {
  return { address, dex: "eval", name: address, token_side: "base", quote_mint: SOL, liquidity_usd_at_lock: liq };
}

// ---------------- A. historical ----------------
line("A. Historical challenges (real CoinGecko data)");
const fx = "eval/fixtures/historical.json";
if (!existsSync(fx)) {
  line("   fixtures missing: run `npm run eval:build` first");
} else {
  const cases = JSON.parse(readFileSync(fx, "utf8")) as HistCase[];
  const rows: Array<Record<string, unknown>> = [];
  let agree = 0;
  let disagree = 0;
  let nc = 0;
  const buckets: Record<string, { n: number; agree: number; disagree: number; nc: number }> = {};
  for (const c of cases) {
    const t = baseTerms({ token: c.token, kind: c.kind, threshold: c.threshold, deadline_utc: c.deadline_utc, pools: c.pools });
    const series: PoolSeries[] = c.pools.map((p, i) => ({ pool: p, candles: c.candles[i] ?? null }));
    const v: Verdict = resolveTerms({ terms: t, primary: series }, cfg);
    const expected = c.label.claim_true ? "WIN_A" : "WIN_B";
    const b = Math.abs(c.offset_pct) <= 0.5 ? "near (±0.5%)" : Math.abs(c.offset_pct) <= 3 ? "clear (±3%)" : "far (10%)";
    buckets[b] ??= { n: 0, agree: 0, disagree: 0, nc: 0 };
    buckets[b].n++;
    let res: string;
    if (v.outcome === "NO_CONTEST") {
      nc++;
      buckets[b].nc++;
      res = `NO_CONTEST (${v.no_contest?.code})`;
    } else if (v.outcome === expected) {
      agree++;
      buckets[b].agree++;
      res = "agree";
    } else {
      disagree++;
      buckets[b].disagree++;
      res = "DISAGREE";
    }
    const gap = v.end?.p !== undefined ? ((v.end.p - c.label.price) / c.label.price) * 100 : null;
    rows.push({ id: c.id, kind: c.kind, threshold: c.threshold, offset_pct: c.offset_pct, label_price: c.label.price, engine_price: v.end?.p ?? null, gap_pct: gap, expected, got: v.outcome, result: res });
    line(`   ${c.id.padEnd(7)} ${c.kind.padEnd(8)} off ${String(c.offset_pct).padStart(4)}%  label ${expected}  engine ${v.outcome.padEnd(10)} ${gap !== null ? `gap ${gap.toFixed(2)}%` : ""}  ${res}`);
  }
  const decided = agree + disagree;
  line(`   => ${cases.length} cases · ${agree} agree · ${disagree} disagree · ${nc} no contest · agreement on decided ${decided ? ((agree / decided) * 100).toFixed(1) : "-"}%`);
  for (const [k, v] of Object.entries(buckets)) line(`      ${k}: ${v.n} cases, ${v.agree} agree, ${v.disagree} disagree, ${v.nc} no contest`);
  results.historical = { cases: cases.length, agree, disagree, no_contest: nc, buckets, rows };
}

// ---------------- B. ambiguous sentences ----------------
line();
line("B. Ambiguous sentences (rule parser, no LLM)");
const now = Date.parse(NOW_ISO);
let bPass = 0;
const bRows: Array<Record<string, unknown>> = [];
for (const c of AMBIGUOUS) {
  const d = ruleParse(c.text, now, "Asia/Jakarta");
  const ev = evaluateWithDeadline(d, {
    nowMs: now,
    groupTz: null,
    tokenAmbiguous: !!c.tokenAmbiguous,
    tokenFound: true,
    otherTokenFound: true,
    minLeadMin: cfg.min_lead_min,
    maxDurationDays: cfg.max_duration_days,
  });
  const got: string[] | "reject" = ev.reject ? "reject" : ev.missing;
  const ok = JSON.stringify(got) === JSON.stringify(c.expect);
  // The first question is what the user actually sees; score it separately.
  const firstOk = got === "reject" || c.expect === "reject" ? ok : got[0] === c.expect[0];
  if (ok) bPass++;
  bRows.push({ text: c.text, expect: c.expect, got, ok, first_question_ok: firstOk, why: c.why, reject_reason: ev.reject ?? null });
  line(`   ${ok ? "pass" : "FAIL"}  ${c.text.padEnd(46)} expect ${JSON.stringify(c.expect).padEnd(24)} got ${JSON.stringify(got)}`);
}
const firstOkN = bRows.filter((r) => r.first_question_ok).length;
line(`   => ${bPass}/${AMBIGUOUS.length} exact · ${firstOkN}/${AMBIGUOUS.length} right first question or right refusal`);
results.ambiguous = { total: AMBIGUOUS.length, exact: bPass, first_ok: firstOkN, rows: bRows };

// ---------------- C. manipulation ----------------
line();
line("C. Manipulation cases");
const mRows: Array<{ id: string; name: string; ok: boolean; detail: string }> = [];
{
  const sel = choosePools(M1_POOLS, SOL, M1_REF, cfg);
  const chosen = sel.pools.map((p) => p.address);
  const ok = chosen.length >= 2 && !chosen.some((a) => a.startsWith("FakeMonero"));
  mRows.push({ id: "M1", name: "Fake MONERO/SOL pools with $1-1.9B fake liquidity (real case)", ok, detail: `chosen: ${chosen.join(", ")}; excluded: ${sel.considered.filter((c) => c.excluded_reason).map((c) => `${c.address} (${c.excluded_reason})`).join("; ")}` });
}
{
  const t = baseTerms({ pools: [poolRef("A"), poolRef("B"), poolRef("C")] });
  const v = resolveTerms({ terms: t, primary: m2().map((s: SeriesSpec, i) => ({ pool: t.pools[i]!, candles: s.candles })) }, cfg);
  mRows.push({ id: "M2", name: "One-minute 4x wick in one pool inside the window", ok: v.outcome === "NO_CONTEST" && v.no_contest?.code === "spike", detail: `${v.outcome} ${v.no_contest?.code ?? ""}: ${v.no_contest?.detail ?? ""}` });
}
{
  const t = baseTerms({ pools: [poolRef("A"), poolRef("B")] });
  const v = resolveTerms({ terms: t, primary: m3().map((s, i) => ({ pool: t.pools[i]!, candles: s.candles })) }, cfg);
  mRows.push({ id: "M3", name: "One pool pushed 8% above the other for the window", ok: v.outcome === "NO_CONTEST" && v.no_contest?.code === "pool_spread", detail: `${v.outcome} ${v.no_contest?.code ?? ""}: ${v.no_contest?.detail ?? ""}` });
}
{
  const sel = choosePools(M4_POOLS, "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", M4_REF, cfg);
  const chosen = sel.pools.map((p) => p.address);
  mRows.push({ id: "M4", name: "Thin $8k pool with pushed price and fake volume", ok: !chosen.includes("ThinBonkPool") && chosen.length >= 2, detail: `chosen: ${chosen.join(", ")}` });
}
{
  const t = baseTerms({ pools: [poolRef("A"), poolRef("B"), poolRef("C")] });
  const v = resolveTerms({ terms: t, primary: m5().map((s, i) => ({ pool: t.pools[i]!, candles: s.candles })) }, cfg);
  mRows.push({ id: "M5", name: "Two of three pools stopped trading two hours before", ok: v.outcome === "NO_CONTEST" && v.no_contest?.code === "insufficient_valid_pools", detail: `${v.outcome} ${v.no_contest?.code ?? ""}: ${v.no_contest?.detail ?? ""}` });
}
for (const r of mRows) line(`   ${r.ok ? "pass" : "FAIL"}  ${r.id} ${r.name}\n         ${r.detail}`);
line(`   => ${mRows.filter((r) => r.ok).length}/${mRows.length} handled`);
results.manipulation = mRows;

// ---------------- D. number guard ----------------
line();
line("D. Number guard on LLM explanations");
const evidence = { price: 0.0000019091994506085176, threshold: "0.000002", spread_pct: 1.0168941086244272, valid_pools: 3 };
const good = "BONK closed at $0.0000019092, under the $0.000002 line, with 3 pools agreeing within 1.02%.";
const bad = "BONK closed at $0.0000019092, about 4.5% under the line, after a 12% drop this week.";
const g1 = guardExplanation(good, evidence);
const g2 = guardExplanation(bad, evidence);
line(`   ${g1.ok ? "pass" : "FAIL"}  faithful sentence accepted`);
line(`   ${!g2.ok ? "pass" : "FAIL"}  invented numbers rejected (${g2.unknown.join(", ")})`);
results.number_guard = { faithful_accepted: g1.ok, invented_rejected: !g2.ok, invented_found: g2.unknown };

writeFileSync("eval/results.json", JSON.stringify(results, null, 1));
line();
line("Wrote eval/results.json");
