/**
 * Hand-written evaluation cases. Expectations were written from what a careful human referee would
 * ask, before running the parser, and are not edited to match its output. Failures are reported.
 */
import type { QuestionKey } from "../src/agent/draft";
import type { Candle } from "../src/core/engine";
import type { GtPool } from "../src/core/coingecko";

/** Thursday 10 Dec 2026, 10:00 WIB. */
export const NOW_ISO = "2026-12-10T03:00:00.000Z";

export interface AmbiguousCase {
  text: string;
  /** Simulate a symbol that matches several real tokens. */
  tokenAmbiguous?: boolean;
  /** Expected open questions in the order Whistle should ask them, or "reject". */
  expect: QuestionKey[] | "reject";
  why: string;
}

export const AMBIGUOUS: AmbiguousCase[] = [
  { text: "BONK tembus 0,00003 Jumat malam", expect: ["time", "tz", "mode"], why: "'malam' is not a time; no time zone; 'tembus' can mean at or any time before" },
  { text: "SOL above 200 Friday 20:00", expect: ["tz", "mode"], why: "no time zone; at the deadline or any time?" },
  { text: "SOL above 200 Friday 20:00 WIB", expect: ["mode"], why: "only the at/any-time question remains" },
  { text: "SOL hits 250 anytime before Friday 20:00 WIB", expect: [], why: "complete: touch claim with explicit window" },
  { text: "JUP naik 10% minggu depan", expect: ["date", "tz"], why: "'next week' is not a deadline; no time zone" },
  { text: "WIF to the moon", expect: "reject", why: "no price or percentage" },
  { text: "BONK below 0.00002 by tomorrow 21:00 WIB", expect: ["mode"], why: "'by' can mean at the deadline or any time before" },
  { text: "SOL at least 250 on Dec 14 18:00 SGT", expect: ["mode"], why: "at or any time?" },
  { text: "PEPE above 0.00001 tomorrow 20:00 WIB", tokenAmbiguous: true, expect: ["token", "mode"], why: "several tokens use the PEPE symbol on Solana" },
  { text: "gm everyone", expect: "reject", why: "not a challenge" },
  { text: "SOL above 200 in 2 hours", expect: ["mode"], why: "relative deadline is exact; at or any time?" },
  { text: "SOL dibawah 150 besok", expect: ["time", "tz", "mode"], why: "date known, time and zone missing" },
  { text: "BONK above 0.00003 yesterday 20:00 WIB", expect: "reject", why: "deadline in the past" },
  { text: "SOL above 200 on 2027-06-01 12:00 UTC", expect: "reject", why: "longer than the 30-day limit" },
  { text: "JTO outperforms JUP by Sunday 21:00 WIB", expect: [], why: "complete outperform claim" },
  { text: "WIF outperforms by Friday 20:00 WIB", expect: "reject", why: "outperform what?" },
  { text: "RAY naik 5% sampai Jumat jam 20:00 WIB", expect: [], why: "complete percent claim in Indonesian" },
  { text: "SOL above 200 Friday 8pm WIB", expect: ["mode"], why: "12-hour time is fine; at or any time?" },
  { text: "SOL above 0 tomorrow 20:00 WIB", expect: "reject", why: "threshold must be above zero" },
  { text: "bonk 0,00003 jumat", expect: "reject", why: "no direction (above/below/up/down)" },
];

// ---------------- manipulation cases ----------------

export const SOL = "So11111111111111111111111111111111111111112";
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";
const MONERO = "MoneroFake1111111111111111111111111111111111";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function gt(address: string, name: string, base: string, quote: string, basePrice: number, quotePrice: number, liq: number, vol: number, dex = "orca"): GtPool {
  return {
    id: `solana_${address}`,
    attributes: {
      address,
      name,
      reserve_in_usd: String(liq),
      base_token_price_usd: String(basePrice),
      quote_token_price_usd: String(quotePrice),
      volume_usd: { h24: String(vol) },
    },
    relationships: { base_token: { data: { id: `solana_${base}` } }, quote_token: { data: { id: `solana_${quote}` } }, dex: { data: { id: dex } } },
  };
}

/** M1: the real case seen while building (docs/RESEARCH.md): fake MONERO/SOL pools with billions of "liquidity" top SOL's pool list. */
export const M1_POOLS: GtPool[] = [
  gt("FakeMoneroPool1", "MONERO / SOL", MONERO, SOL, 0.0001, 291.4, 1_900_000_000, 9_000_000, "raydium-clmm"),
  gt("FakeMoneroPool2", "MONERO / SOL", MONERO, SOL, 0.0001, 279.2, 1_400_000_000, 8_000_000, "raydium-clmm"),
  gt("FakeMoneroPool3", "MONERO / SOL", MONERO, SOL, 0.0001, 303.0, 1_000_000_000, 7_500_000, "raydium-clmm"),
  gt("RealSolUsdcOrca", "SOL / USDC", SOL, USDC, 60.82, 1, 14_600_000, 5_000_000, "orca"),
  gt("RealSolUsdcRay", "SOL / USDC", SOL, USDC, 60.79, 1, 6_100_000, 3_000_000, "raydium"),
  gt("RealSolUsdtOrca", "SOL / USDT", SOL, USDT, 60.85, 1, 2_200_000, 900_000, "orca"),
];
export const M1_REF = 60.81;

/** M4: a thin pool with a pushed price and fake volume tries to get picked for BONK. */
export const M4_POOLS: GtPool[] = [
  gt("ThinBonkPool", "BONK / USDC", BONK, USDC, 0.0000031, 1, 8_000, 50_000_000, "meteora"),
  gt("BonkSolRay", "BONK / SOL", BONK, SOL, 0.0000019, 60.8, 3_000_000, 2_000_000, "raydium"),
  gt("BonkUsdcOrca", "BONK / USDC", BONK, USDC, 0.00000191, 1, 1_200_000, 900_000, "orca"),
  gt("BonkSolMeteora", "BONK / SOL", BONK, SOL, 0.0000019, 60.8, 400_000, 300_000, "meteora"),
];
export const M4_REF = 0.0000019;

export interface SeriesSpec {
  label: string;
  candles: Candle[];
}

function flat(from: number, to: number, close: number, every = 60, over: Record<number, number> = {}): Candle[] {
  const out: Candle[] = [];
  for (let t = from; t < to; t += every) {
    const c = over[t] ?? close;
    out.push([t, c, c, c, c, 100]);
  }
  return out;
}

export const MD = Date.parse("2026-12-09T13:00:00.000Z") / 1000;

/** M2: someone buys one pool up 4x for a single minute inside the window. */
export function m2(): SeriesSpec[] {
  return [
    { label: "pool A (wicked)", candles: flat(MD - 3600, MD, 0.0000019, 60, { [MD - 120]: 0.0000079 }) },
    { label: "pool B", candles: flat(MD - 3600, MD, 0.0000019) },
    { label: "pool C", candles: flat(MD - 3600, MD, 0.00000191) },
  ];
}

/** M3: one pool is pushed 8% above the others for the whole window. */
export function m3(): SeriesSpec[] {
  return [
    { label: "pool A (pushed)", candles: flat(MD - 3600, MD - 300, 0.0000019).concat(flat(MD - 300, MD, 0.000002052)) },
    { label: "pool B", candles: flat(MD - 3600, MD, 0.0000019) },
  ];
}

/** M5: two pools stopped trading two hours ago; only one is live. */
export function m5(): SeriesSpec[] {
  return [
    { label: "pool A (stale)", candles: flat(MD - 4 * 3600, MD - 2 * 3600, 0.0000019) },
    { label: "pool B (stale)", candles: flat(MD - 4 * 3600, MD - 2 * 3600, 0.0000019) },
    { label: "pool C", candles: flat(MD - 3600, MD, 0.0000019) },
  ];
}
