import { z } from "zod";
import { hashCanonical } from "./canonical";

/** Decimal string, e.g. "0.00003". Kept as text so hashing never depends on float formatting. */
export const Decimal = z.string().regex(/^-?\d+(\.\d+)?$/, "decimal string");

export const TokenRef = z.object({
  mint: z.string().min(32).max(44),
  symbol: z.string().min(1).max(20),
  name: z.string().min(1).max(80),
  coingecko_id: z.string().nullable().optional(),
});
export type TokenRef = z.infer<typeof TokenRef>;

export const PoolRef = z.object({
  address: z.string(),
  dex: z.string(),
  name: z.string(),
  /** Which side of the pool the challenged token is on. */
  token_side: z.enum(["base", "quote"]),
  quote_mint: z.string(),
  liquidity_usd_at_lock: z.number(),
});
export type PoolRef = z.infer<typeof PoolRef>;

export const Party = z.object({ tg_id: z.string(), username: z.string().nullable() });

export const Kind = z.enum([
  "above_at", // price at the deadline is above threshold
  "below_at", // price at the deadline is below threshold
  "touch_above", // price trades above threshold at any minute between start and deadline
  "touch_below",
  "pct_change_by", // change from start to deadline is at least pct (or at most, if pct < 0)
  "outperform", // token beats other_token's % change from start to deadline
]);
export type Kind = z.infer<typeof Kind>;

export const Terms = z.object({
  id: z.string(),
  created_at_utc: z.string(),
  challenger_tg: Party,
  opponent_tg: Party.nullable(),
  token: TokenRef,
  metric: z.literal("price_usd"),
  kind: Kind,
  threshold: Decimal.optional(),
  pct: Decimal.optional(),
  other_token: TokenRef.optional(),
  /** Start of the measured period (pct_change_by, touch_*, outperform). */
  start_utc: z.string().optional(),
  deadline_utc: z.string(),
  tz_display: z.string(),
  rule_version: z.string(),
  sources: z.array(z.string()),
  /** Pools fixed at lock time (empty while the challenge is a draft). */
  pools: z.array(PoolRef),
  other_pools: z.array(PoolRef).optional(),
});
export type Terms = z.infer<typeof Terms>;

export const DEFAULT_SOURCES = ["onchain_pool_ohlcv_minute", "onchain_simple_token_price", "coins_market_chart_range"];

export function termsHash(terms: Terms): string {
  return hashCanonical(Terms.parse(terms));
}

export function needsStart(kind: Kind): boolean {
  return kind === "pct_change_by" || kind === "outperform" || kind === "touch_above" || kind === "touch_below";
}

export function needsThreshold(kind: Kind): boolean {
  return kind === "above_at" || kind === "below_at" || kind === "touch_above" || kind === "touch_below";
}

/** Plain-English statement of what side A (the challenger) claims. */
export function claimText(t: Pick<Terms, "kind" | "token" | "threshold" | "pct" | "other_token">): string {
  const s = t.token.symbol;
  switch (t.kind) {
    case "above_at":
      return `${s} is above $${t.threshold} at the deadline`;
    case "below_at":
      return `${s} is below $${t.threshold} at the deadline`;
    case "touch_above":
      return `${s} trades above $${t.threshold} at any minute before the deadline`;
    case "touch_below":
      return `${s} trades below $${t.threshold} at any minute before the deadline`;
    case "pct_change_by": {
      const p = Number(t.pct);
      return p >= 0 ? `${s} is up at least ${t.pct}% by the deadline` : `${s} is down at least ${t.pct!.replace("-", "")}% by the deadline`;
    }
    case "outperform":
      return `${s} gains more (in %) than ${t.other_token?.symbol} by the deadline`;
  }
}
