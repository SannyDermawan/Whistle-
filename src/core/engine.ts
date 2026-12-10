/**
 * Whistle resolution engine, rule v1. Pure and deterministic: same inputs, same verdict.
 * The LLM never runs here. See docs/RULES.md for the rule text.
 */
import type { RuleConfig } from "./rules";
import type { PoolRef, Terms } from "./terms";

/** GeckoTerminal/CoinGecko OHLCV row: [unix seconds, open, high, low, close, volume]. */
export type Candle = [number, number, number, number, number, number];

export interface PoolSeries {
  pool: PoolRef;
  /** null when the data could not be fetched. Sorted ascending by time. */
  candles: Candle[] | null;
}

export type Outcome = "WIN_A" | "WIN_B" | "NO_CONTEST";

export type NoContestCode =
  | "insufficient_valid_pools"
  | "pool_spread"
  | "spike"
  | "data_unavailable"
  | "low_coverage";

export interface SlotValue {
  t: number;
  close: number;
  carried: boolean;
}

export interface PoolReading {
  pool: string;
  dex: string;
  name: string;
  liquidity_usd_at_lock: number;
  valid: boolean;
  invalid_reason?: "no_data" | "low_liquidity" | "stale" | "no_trade_before_window";
  last_trade_t?: number;
  candles_in_window: number;
  slots: SlotValue[];
  p_pool?: number;
  spike?: { close: number; t: number; window_median: number; ratio: number };
}

export interface PricePoint {
  at: number;
  window_start: number;
  pools: PoolReading[];
  valid_pools: number;
  p?: number;
  spread_pct?: number;
  no_contest?: { code: NoContestCode; detail: string };
}

export interface TouchResult {
  start: number;
  end: number;
  minutes: number;
  covered_minutes: number;
  coverage: number;
  touched_at?: number;
  touched_price?: number;
  extreme_price?: number;
}

export interface Verdict {
  outcome: Outcome;
  claim_true?: boolean;
  no_contest?: { code: NoContestCode; detail: string };
  rule_version: string;
  /** Every number a message may quote. */
  numbers: Record<string, number | string>;
  end?: PricePoint;
  start?: PricePoint;
  other_end?: PricePoint;
  other_start?: PricePoint;
  touch?: TouchResult;
}

export function median(xs: number[]): number {
  if (xs.length === 0) throw new Error("median of empty list");
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function isoToSec(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`bad time: ${iso}`);
  return Math.floor(ms / 1000);
}

export function floorMinute(sec: number): number {
  return sec - (((sec % 60) + 60) % 60);
}

/** Last candle with t <= at (binary search), or undefined. */
function lastAtOrBefore(candles: Candle[], at: number): Candle | undefined {
  let lo = 0;
  let hi = candles.length - 1;
  let ans: Candle | undefined;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid]![0] <= at) {
      ans = candles[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/**
 * One pool's price at `at` (a minute boundary): median of the closes of the `window_min`
 * one-minute slots before `at`. Minutes without swaps carry the previous close forward.
 */
export function readPool(series: PoolSeries, at: number, cfg: RuleConfig): PoolReading {
  const { pool } = series;
  const base: PoolReading = {
    pool: pool.address,
    dex: pool.dex,
    name: pool.name,
    liquidity_usd_at_lock: pool.liquidity_usd_at_lock,
    valid: false,
    candles_in_window: 0,
    slots: [],
  };
  if (!series.candles) return { ...base, invalid_reason: "no_data" };
  if (pool.liquidity_usd_at_lock < cfg.min_liquidity_usd) return { ...base, invalid_reason: "low_liquidity" };

  const candles = series.candles;
  const windowStart = at - cfg.window_min * 60;
  const slots: SlotValue[] = [];
  for (let t = windowStart; t < at; t += 60) {
    const c = lastAtOrBefore(candles, t);
    if (!c) return { ...base, invalid_reason: "no_trade_before_window" };
    slots.push({ t, close: c[4], carried: c[0] !== t });
  }
  const last = lastAtOrBefore(candles, at - 60)!;
  const lastTradeEnd = last[0] + 60;
  const inWindow = candles.filter((c) => c[0] >= windowStart && c[0] < at);
  const reading: PoolReading = {
    ...base,
    last_trade_t: last[0],
    candles_in_window: inWindow.length,
    slots,
  };
  if (at - lastTradeEnd > cfg.max_staleness_min * 60) return { ...reading, invalid_reason: "stale" };

  const p = median(slots.map((s) => s.close));
  reading.p_pool = p;
  reading.valid = true;
  // Spike check on real (traded) minutes in the window.
  for (const c of inWindow) {
    const ratio = c[4] >= p ? c[4] / p : p / c[4];
    if (ratio > cfg.spike_ratio && (!reading.spike || ratio > reading.spike.ratio)) {
      reading.spike = { close: c[4], t: c[0], window_median: p, ratio };
    }
  }
  return reading;
}

/** Price of the token at a minute boundary across its locked pools. */
export function pricePoint(series: PoolSeries[], at: number, cfg: RuleConfig): PricePoint {
  const pools = series.map((s) => readPool(s, at, cfg));
  const valid = pools.filter((p) => p.valid);
  const out: PricePoint = { at, window_start: at - cfg.window_min * 60, pools, valid_pools: valid.length };

  if (series.length > 0 && series.every((s) => s.candles === null)) {
    out.no_contest = { code: "data_unavailable", detail: "No pool data could be fetched." };
    return out;
  }
  const spiked = valid.find((p) => p.spike);
  if (spiked?.spike) {
    out.no_contest = {
      code: "spike",
      detail: `Pool ${spiked.name} (${spiked.dex}) printed a close ${spiked.spike.ratio.toFixed(2)}x away from its window median.`,
    };
  }
  if (valid.length < cfg.min_valid_pools) {
    out.no_contest = {
      code: "insufficient_valid_pools",
      detail: `Only ${valid.length} of ${pools.length} pools had fresh, liquid data; ${cfg.min_valid_pools} are required.`,
    };
    return out;
  }
  const prices = valid.map((p) => p.p_pool!);
  const hi = Math.max(...prices);
  const lo = Math.min(...prices);
  out.spread_pct = ((hi - lo) / lo) * 100;
  out.p = median(prices);
  if (!out.no_contest && out.spread_pct > cfg.max_pool_spread_pct) {
    out.no_contest = {
      code: "pool_spread",
      detail: `Pool prices disagree by ${out.spread_pct.toFixed(2)}% (limit ${cfg.max_pool_spread_pct}%).`,
    };
  }
  return out;
}

/**
 * Touch kinds: walk every minute in [start, end). A minute counts only when at least
 * `min_valid_pools` pools have a fresh close and they agree within `max_pool_spread_pct`.
 * The minute's price is the median of those closes.
 */
export function touchScan(
  series: PoolSeries[],
  start: number,
  end: number,
  threshold: number,
  dir: "above" | "below",
  cfg: RuleConfig,
): TouchResult {
  const res: TouchResult = { start, end, minutes: 0, covered_minutes: 0, coverage: 0 };
  const idx = series.map(() => -1);
  for (let t = start; t < end; t += 60) {
    res.minutes++;
    const closes: number[] = [];
    series.forEach((s, i) => {
      if (!s.candles || s.pool.liquidity_usd_at_lock < cfg.min_liquidity_usd) return;
      const cs = s.candles;
      while (idx[i]! + 1 < cs.length && cs[idx[i]! + 1]![0] <= t) idx[i]!++;
      const c = cs[idx[i]!];
      if (!c) return;
      if (t - (c[0] + 60) > cfg.max_staleness_min * 60) return;
      closes.push(c[4]);
    });
    if (closes.length < cfg.min_valid_pools) continue;
    const spread = ((Math.max(...closes) - Math.min(...closes)) / Math.min(...closes)) * 100;
    if (spread > cfg.max_pool_spread_pct) continue;
    res.covered_minutes++;
    const m = median(closes);
    if (res.extreme_price === undefined) res.extreme_price = m;
    else res.extreme_price = dir === "above" ? Math.max(res.extreme_price, m) : Math.min(res.extreme_price, m);
    const hit = dir === "above" ? m > threshold : m < threshold;
    if (hit && res.touched_at === undefined) {
      res.touched_at = t;
      res.touched_price = m;
    }
  }
  res.coverage = res.minutes ? res.covered_minutes / res.minutes : 0;
  return res;
}

export interface ResolveInput {
  terms: Terms;
  primary: PoolSeries[];
  other?: PoolSeries[];
}

function ncVerdict(cfg: RuleConfig, nc: { code: NoContestCode; detail: string }, extra: Partial<Verdict>): Verdict {
  return { outcome: "NO_CONTEST", no_contest: nc, rule_version: cfg.version, numbers: {}, ...extra };
}

export function resolveTerms(input: ResolveInput, cfg: RuleConfig): Verdict {
  const { terms } = input;
  if (terms.rule_version !== cfg.version) throw new Error("rule version mismatch");
  const D = floorMinute(isoToSec(terms.deadline_utc));
  const S = terms.start_utc ? floorMinute(isoToSec(terms.start_utc)) : undefined;
  const numbers: Record<string, number | string> = {
    window_min: cfg.window_min,
    min_valid_pools: cfg.min_valid_pools,
    max_pool_spread_pct: cfg.max_pool_spread_pct,
    spike_ratio: cfg.spike_ratio,
    min_liquidity_usd: cfg.min_liquidity_usd,
    pools_locked: input.primary.length,
  };
  if (terms.threshold) numbers.threshold = Number(terms.threshold);
  if (terms.pct) numbers.pct = Number(terms.pct);

  const withPoint = (pp: PricePoint, prefix: string) => {
    numbers[`${prefix}valid_pools`] = pp.valid_pools;
    if (pp.p !== undefined) numbers[`${prefix}price`] = pp.p;
    if (pp.spread_pct !== undefined) numbers[`${prefix}spread_pct`] = pp.spread_pct;
    for (const r of pp.pools) if (r.p_pool !== undefined) numbers[`${prefix}pool_${r.pool.slice(0, 6)}`] = r.p_pool;
  };

  switch (terms.kind) {
    case "above_at":
    case "below_at": {
      const end = pricePoint(input.primary, D, cfg);
      withPoint(end, "");
      if (end.no_contest) return ncVerdict(cfg, end.no_contest, { end, numbers });
      const th = Number(terms.threshold);
      const claim = terms.kind === "above_at" ? end.p! > th : end.p! < th;
      return { outcome: claim ? "WIN_A" : "WIN_B", claim_true: claim, rule_version: cfg.version, numbers, end };
    }
    case "pct_change_by": {
      if (S === undefined) throw new Error("start_utc required");
      const start = pricePoint(input.primary, S, cfg);
      const end = pricePoint(input.primary, D, cfg);
      withPoint(start, "start_");
      withPoint(end, "");
      const nc = start.no_contest ?? end.no_contest;
      if (nc) return ncVerdict(cfg, nc, { start, end, numbers });
      const change = (end.p! / start.p! - 1) * 100;
      numbers.change_pct = change;
      const target = Number(terms.pct);
      const claim = target >= 0 ? change >= target : change <= target;
      return { outcome: claim ? "WIN_A" : "WIN_B", claim_true: claim, rule_version: cfg.version, numbers, start, end };
    }
    case "outperform": {
      if (S === undefined || !input.other) throw new Error("start_utc and other pools required");
      const start = pricePoint(input.primary, S, cfg);
      const end = pricePoint(input.primary, D, cfg);
      const oStart = pricePoint(input.other, S, cfg);
      const oEnd = pricePoint(input.other, D, cfg);
      withPoint(start, "start_");
      withPoint(end, "");
      withPoint(oStart, "other_start_");
      withPoint(oEnd, "other_");
      const nc = start.no_contest ?? end.no_contest ?? oStart.no_contest ?? oEnd.no_contest;
      const extra = { start, end, other_start: oStart, other_end: oEnd, numbers };
      if (nc) return ncVerdict(cfg, nc, extra);
      const a = (end.p! / start.p! - 1) * 100;
      const b = (oEnd.p! / oStart.p! - 1) * 100;
      numbers.change_pct = a;
      numbers.other_change_pct = b;
      const claim = a > b;
      return { outcome: claim ? "WIN_A" : "WIN_B", claim_true: claim, rule_version: cfg.version, ...extra };
    }
    case "touch_above":
    case "touch_below": {
      if (S === undefined) throw new Error("start_utc required");
      const th = Number(terms.threshold);
      const dir = terms.kind === "touch_above" ? "above" : "below";
      if (input.primary.every((s) => s.candles === null)) {
        return ncVerdict(cfg, { code: "data_unavailable", detail: "No pool data could be fetched." }, { numbers });
      }
      const touch = touchScan(input.primary, S, D, th, dir, cfg);
      numbers.minutes_checked = touch.minutes;
      numbers.coverage_pct = touch.coverage * 100;
      if (touch.extreme_price !== undefined) numbers.extreme_price = touch.extreme_price;
      if (touch.touched_at !== undefined) {
        numbers.touched_price = touch.touched_price!;
        return { outcome: "WIN_A", claim_true: true, rule_version: cfg.version, numbers, touch };
      }
      if (touch.coverage < cfg.min_touch_coverage) {
        return ncVerdict(
          cfg,
          {
            code: "low_coverage",
            detail: `Only ${(touch.coverage * 100).toFixed(1)}% of minutes had at least ${cfg.min_valid_pools} agreeing, fresh pools (need ${cfg.min_touch_coverage * 100}%).`,
          },
          { touch, numbers },
        );
      }
      return { outcome: "WIN_B", claim_true: false, rule_version: cfg.version, numbers, touch };
    }
  }
}
