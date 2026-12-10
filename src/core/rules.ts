/**
 * Resolution rule versions. A challenge stores the version it was locked with and is always
 * settled with that version, even after newer versions ship. Never edit a published version:
 * add a new one.
 */

export const MINTS = {
  SOL: "So11111111111111111111111111111111111111112",
  USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
} as const;

export interface RuleConfig {
  version: string;
  /** Minutes before the deadline whose closes are used: [deadline - window, deadline). */
  window_min: number;
  /** Wait this long after the deadline before fetching, so the last candles are in. */
  settle_delay_min: number;
  /** Pools chosen at lock time. */
  max_pools: number;
  /** Fewer valid pools than this means NO CONTEST. */
  min_valid_pools: number;
  /** A pool needs at least this much liquidity (USD) at lock time. */
  min_liquidity_usd: number;
  /** At lock, a pool's price must be within this % of CoinGecko's aggregated onchain price. */
  lock_price_sanity_pct: number;
  /** Highest vs lowest pool price above this % means NO CONTEST. */
  max_pool_spread_pct: number;
  /** Any minute close in the window above ratio x (or below 1/ratio x) the window median = spike. */
  spike_ratio: number;
  /** A pool whose last trade is older than this (minutes) at the deadline is not valid. */
  max_staleness_min: number;
  /** "touch" kinds: share of minutes that must have >= min_valid_pools fresh pools. */
  min_touch_coverage: number;
  /** Data fetch: attempts and the span they are spread over. */
  fetch_attempts: number;
  fetch_span_min: number;
  /** Dispute: second path differs from P by more than this % -> NO CONTEST. */
  dispute_tolerance_pct: number;
  /** Dispute: second-path point must be within this many minutes of the deadline. */
  dispute_max_gap_min: number;
  /** Minutes after a verdict during which the losing side can dispute. */
  dispute_window_min: number;
  /** Deadline must be at least this far after creation (minutes). */
  min_lead_min: number;
  /** Longest challenge (days). */
  max_duration_days: number;
  /** Quote assets a pool may be paired with. */
  trusted_quotes: string[];
}

export const RULES: Record<string, RuleConfig> = {
  v1: {
    version: "v1",
    window_min: 5,
    settle_delay_min: 3,
    max_pools: 3,
    min_valid_pools: 2,
    min_liquidity_usd: 50_000,
    lock_price_sanity_pct: 5,
    max_pool_spread_pct: 5,
    spike_ratio: 3,
    max_staleness_min: 30,
    min_touch_coverage: 0.9,
    fetch_attempts: 3,
    fetch_span_min: 30,
    dispute_tolerance_pct: 5,
    dispute_max_gap_min: 60,
    dispute_window_min: 60,
    min_lead_min: 10,
    max_duration_days: 30,
    trusted_quotes: [MINTS.SOL, MINTS.USDC, MINTS.USDT],
  },
};

export const CURRENT_RULE_VERSION = "v1";

export function getRules(version: string): RuleConfig {
  const r = RULES[version];
  if (!r) throw new Error(`Unknown rule version: ${version}`);
  return r;
}
