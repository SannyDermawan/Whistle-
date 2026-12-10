import type { RuleConfig } from "./rules";

export interface SecondPathPoint {
  source: "coins_market_chart_range" | "onchain_simple_token_price";
  /** Unix seconds of the data point used. */
  t: number;
  price: number;
}

export interface DisputeResult {
  result: "UPHELD" | "NO_CONTEST" | "UNAVAILABLE";
  detail: string;
  diff_pct?: number;
  gap_min?: number;
  second?: SecondPathPoint;
}

/**
 * Dispute check: compare the primary price P with an independent CoinGecko aggregated price
 * near the deadline. A verdict is never flipped from A to B: it is upheld or becomes NO CONTEST.
 * If no second-path point is close enough in time, the verdict is upheld and the reason recorded.
 */
export function checkDispute(
  primaryPrice: number | undefined,
  deadline: number,
  candidates: SecondPathPoint[],
  cfg: RuleConfig,
): DisputeResult {
  if (primaryPrice === undefined) {
    return { result: "UPHELD", detail: "The verdict was already NO CONTEST; nothing to compare." };
  }
  const usable = candidates
    .map((c) => ({ c, gap: Math.abs(c.t - deadline) / 60 }))
    .filter((x) => x.gap <= cfg.dispute_max_gap_min && x.c.price > 0)
    .sort((a, b) => a.gap - b.gap);
  if (usable.length === 0) {
    return {
      result: "UNAVAILABLE",
      detail: `No second-path price within ${cfg.dispute_max_gap_min} minutes of the deadline. The verdict stands on the primary data.`,
    };
  }
  const { c, gap } = usable[0]!;
  const diff = (Math.abs(c.price - primaryPrice) / primaryPrice) * 100;
  if (diff > cfg.dispute_tolerance_pct) {
    return {
      result: "NO_CONTEST",
      detail: `CoinGecko's aggregated price differs from the pool median by ${diff.toFixed(2)}% (limit ${cfg.dispute_tolerance_pct}%).`,
      diff_pct: diff,
      gap_min: gap,
      second: c,
    };
  }
  return {
    result: "UPHELD",
    detail: `CoinGecko's aggregated price is within ${diff.toFixed(2)}% of the pool median (limit ${cfg.dispute_tolerance_pct}%).`,
    diff_pct: diff,
    gap_min: gap,
    second: c,
  };
}
