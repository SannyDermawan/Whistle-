import type { Candle, PoolSeries } from "../src/core/engine";
import type { PoolRef, Terms } from "../src/core/terms";

export const D_ISO = "2026-12-12T13:00:00.000Z";
export const D = Date.parse(D_ISO) / 1000;

export function pool(address: string, liquidity = 200_000, dex = "orca"): PoolRef {
  return {
    address,
    dex,
    name: `TOK / USDC (${address})`,
    token_side: "base",
    quote_mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    liquidity_usd_at_lock: liquidity,
  };
}

/** Candles every minute from `from` to `to` (exclusive) with a constant close, unless overridden. */
export function flat(from: number, to: number, close: number, every = 60, overrides: Record<number, number> = {}): Candle[] {
  const out: Candle[] = [];
  for (let t = from; t < to; t += every) {
    const c = overrides[t] ?? close;
    out.push([t, c, c, c, c, 100]);
  }
  return out;
}

export function series(address: string, candles: Candle[] | null, liquidity = 200_000): PoolSeries {
  return { pool: pool(address, liquidity), candles };
}

export function terms(over: Partial<Terms> = {}): Terms {
  return {
    id: "t1",
    created_at_utc: "2026-12-10T00:00:00.000Z",
    challenger_tg: { tg_id: "1", username: "andi" },
    opponent_tg: { tg_id: "2", username: "budi" },
    token: { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk", coingecko_id: "bonk" },
    metric: "price_usd",
    kind: "above_at",
    threshold: "0.00003",
    deadline_utc: D_ISO,
    tz_display: "Asia/Jakarta",
    rule_version: "v1",
    sources: ["onchain_pool_ohlcv_minute"],
    pools: [],
    ...over,
  };
}
