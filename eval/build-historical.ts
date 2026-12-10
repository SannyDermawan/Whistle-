/**
 * Builds eval/fixtures/historical.json: 30 past challenges on real CoinGecko data.
 *
 * For each (token, deadline):
 *   - pools are chosen with the same rule as the bot (today's pool list, see the caveat in docs/EVAL.md)
 *   - minute candles for those pools around the deadline are fetched and stored
 *   - an independent label comes from CoinGecko's aggregated coin price (/coins/{id}/market_chart/range),
 *     a different data path from the pool candles the engine uses
 *   - the threshold is set at a fixed offset from that label price, so we know which side should win
 *
 * Fixtures are committed, so `npm run eval` is offline and deterministic.
 * Run: npm run eval:build   (keyless works, about 15 minutes at the public rate limit)
 */
import { loadEnv } from "../src/env";
loadEnv();
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { CoinGecko, sqlCache } from "../src/core/coingecko";
import { get, run } from "../src/db";
import { findTokenCandidates, pickToken, selectPools } from "../src/core/market";
import { getRules } from "../src/core/rules";
import type { Candle } from "../src/core/engine";
import type { PoolRef, TokenRef } from "../src/core/terms";

export interface HistCase {
  id: string;
  token: TokenRef;
  kind: "above_at" | "below_at";
  threshold: string;
  deadline_utc: string;
  offset_pct: number;
  label: { price: number; t: number; source: string; claim_true: boolean };
  pools: PoolRef[];
  candles: Array<Candle[] | null>;
}

// Extra tokens are fallbacks: stop at 30 cases.
const TOKENS = ["SOL", "BONK", "JUP", "WIF", "RAY", "PYTH", "JTO", "POPCAT", "ORCA"];
const HOURS = [13, 2, 20, 9, 16]; // UTC, varied across the day
const OFFSETS = [3, -3, 0.5, -0.5, 10]; // threshold = label price * (1 + offset/100)

function decimalStr(x: number): string {
  const digits = Math.max(2, -Math.floor(Math.log10(x)) + 3);
  return x.toFixed(Math.min(digits, 12)).replace(/0+$/, "").replace(/\.$/, "");
}

async function main() {
  const out = "eval/fixtures/historical.json";
  const cg = new CoinGecko({ cache: sqlCache({ get, run }) });
  const cfg = getRules("v1");
  const prev: HistCase[] = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as HistCase[]) : [];
  const cases: HistCase[] = [...prev];
  const have = new Set(prev.map((c) => c.id));
  console.log(`CoinGecko mode: ${cg.mode}`);
  for (let ti = 0; ti < TOKENS.length && cases.length < 30; ti++) {
    const sym = TOKENS[ti]!;
    const { candidates } = await findTokenCandidates(cg, sym);
    const pick = pickToken(candidates);
    const token: TokenRef | undefined = pick.kind === "picked" ? pick.token : pick.kind === "ask" ? { ...pick.options[0]!, coingecko_id: pick.options[0]!.coingecko_id ?? null } : undefined;
    if (!token?.coingecko_id) {
      console.log(`skip ${sym}: no listed coin`);
      continue;
    }
    const sel = await selectPools(cg, token.mint, cfg);
    if (sel.pools.length < 2) {
      console.log(`skip ${sym}: ${sel.pools.length} pools`);
      continue;
    }
    for (let k = 0; k < 5; k++) {
      if (cases.length >= 30) break;
      const id = `${sym}-${k}`;
      if (have.has(id)) continue;
      const d = new Date();
      d.setUTCDate(d.getUTCDate() - (k + 1));
      // On the hour: for past dates CoinGecko's aggregated chart is hourly, so the label point sits at the deadline.
      d.setUTCHours(HOURS[(k + ti) % HOURS.length]!, 0, 0, 0);
      const D = Math.floor(d.getTime() / 1000);
      // independent label
      const mc = await cg.marketChartRange(token.coingecko_id, D - 3600, D + 3600);
      const pts = mc.data.prices.map(([ms, p]) => ({ t: Math.floor(ms / 1000), p }));
      const near = [...pts].sort((a, b) => Math.abs(a.t - D) - Math.abs(b.t - D))[0];
      if (!near || Math.abs(D - near.t) > 10 * 60) {
        console.log(`skip ${id}: no aggregated price near deadline`);
        continue;
      }
      const off = OFFSETS[k]!;
      const kind: HistCase["kind"] = (k + ti) % 2 === 0 ? "above_at" : "below_at";
      const thr = near.p * (1 + off / 100);
      const threshold = decimalStr(thr);
      const claim_true = kind === "above_at" ? near.p > Number(threshold) : near.p < Number(threshold);
      // candles for the window plus staleness lookback
      const before = D;
      const candles: Array<Candle[] | null> = [];
      for (const p of sel.pools) {
        try {
          const r = await cg.poolOhlcvMinute(p.address, token.mint, before, 100);
          candles.push((r.data.data.attributes.ohlcv_list ?? []).map((c) => c.map(Number) as Candle).filter((c) => c[0] < D && c[0] >= D - 60 * 60).sort((a, b) => a[0] - b[0]));
        } catch (e) {
          console.log(`  ${id} pool ${p.address.slice(0, 6)} failed: ${e instanceof Error ? e.message : e}`);
          candles.push(null);
        }
      }
      cases.push({
        id,
        token,
        kind,
        threshold,
        deadline_utc: new Date(D * 1000).toISOString(),
        offset_pct: off,
        label: { price: near.p, t: near.t, source: "coins_market_chart_range", claim_true },
        pools: sel.pools,
        candles,
      });
      console.log(`${id} ${kind} ${threshold} label ${near.p} -> ${claim_true ? "A" : "B"}`);
      mkdirSync("eval/fixtures", { recursive: true });
      writeFileSync(out, JSON.stringify(cases, null, 1));
    }
  }
  console.log(`${cases.length} cases written to ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
