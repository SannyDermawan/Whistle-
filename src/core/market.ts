/**
 * Market data steps: which token, which pools, which candles. Every call is returned as evidence.
 */
import { CoinGecko, mintFromGtId, type CallRecord, type GtPool } from "./coingecko";
import type { Candle, PoolSeries } from "./engine";
import type { RuleConfig } from "./rules";
import { MINTS } from "./rules";
import type { PoolRef, TokenRef } from "./terms";
import type { SecondPathPoint } from "./dispute";

export interface TokenCandidate extends TokenRef {
  liquidity_usd: number;
  listed: boolean;
}

const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function looksLikeMint(s: string): boolean {
  return MINT_RE.test(s.trim());
}

const KNOWN: Record<string, TokenRef> = {
  SOL: { mint: MINTS.SOL, symbol: "SOL", name: "Solana", coingecko_id: "solana" },
};

/** Find Solana tokens matching a symbol (or a mint). Sorted best first. */
export async function findTokenCandidates(
  cg: CoinGecko,
  input: string,
): Promise<{ candidates: TokenCandidate[]; calls: CallRecord[] }> {
  const calls: CallRecord[] = [];
  const q = input.trim().replace(/^\$/, "");
  if (looksLikeMint(q)) {
    const info = await cg.tokenInfo(q);
    calls.push(info.call);
    const a = info.data.data.attributes as { name?: string; symbol?: string; coingecko_coin_id?: string | null };
    const liq = await poolLiquidity(cg, q, calls);
    return {
      candidates: [{ mint: q, symbol: String(a.symbol ?? "?"), name: String(a.name ?? "?"), coingecko_id: a.coingecko_coin_id ?? null, liquidity_usd: liq, listed: !!a.coingecko_coin_id }],
      calls,
    };
  }
  const sym = q.toUpperCase();
  const byMint = new Map<string, TokenCandidate>();
  if (KNOWN[sym]) byMint.set(KNOWN[sym].mint, { ...KNOWN[sym], liquidity_usd: 0, listed: true });

  const list = await cg.coinsListWithPlatforms();
  calls.push({ ...list.call });
  for (const c of list.data) {
    const mint = c.platforms?.solana;
    if (mint && c.symbol.toUpperCase() === sym && !byMint.has(mint)) {
      byMint.set(mint, { mint, symbol: c.symbol.toUpperCase(), name: c.name, coingecko_id: c.id, liquidity_usd: 0, listed: true });
    }
  }

  // Unlisted long-tail tokens: onchain pool search.
  try {
    const sp = await cg.searchPools(q);
    calls.push(sp.call);
    const tokens = new Map<string, { symbol: string; name: string }>();
    for (const inc of sp.data.included ?? []) {
      if (inc.type === "token") tokens.set(inc.id, { symbol: String(inc.attributes.symbol ?? ""), name: String(inc.attributes.name ?? "") });
    }
    for (const p of sp.data.data) {
      for (const side of ["base_token", "quote_token"] as const) {
        const id = p.relationships[side].data.id;
        const t = tokens.get(id);
        const mint = mintFromGtId(id);
        if (!t || t.symbol.toUpperCase() !== sym) continue;
        const liq = Number(p.attributes.reserve_in_usd ?? 0);
        const existing = byMint.get(mint);
        if (existing) existing.liquidity_usd += liq;
        else byMint.set(mint, { mint, symbol: t.symbol.toUpperCase(), name: t.name, coingecko_id: null, liquidity_usd: liq, listed: false });
      }
    }
  } catch {
    // Pool search is optional (keyless coins path may still work).
  }

  // Listed candidates without pool-search hits: look up their pools (at most 3 lookups).
  let lookups = 0;
  for (const c of byMint.values()) {
    if (c.liquidity_usd === 0 && lookups < 3) {
      lookups++;
      try {
        c.liquidity_usd = await poolLiquidity(cg, c.mint, calls);
      } catch {
        /* leave 0 */
      }
    }
  }
  const candidates = [...byMint.values()].sort((a, b) => Number(b.listed) - Number(a.listed) || b.liquidity_usd - a.liquidity_usd);
  return { candidates, calls };
}

async function poolLiquidity(cg: CoinGecko, mint: string, calls: CallRecord[]): Promise<number> {
  const r = await cg.tokenPools(mint);
  calls.push(r.call);
  return r.data.data.reduce((s, p) => s + Number(p.attributes.reserve_in_usd ?? 0), 0);
}

export type TokenPick = { kind: "picked"; token: TokenRef } | { kind: "ask"; options: TokenCandidate[] } | { kind: "none" };

/**
 * Auto-pick only when there is no real doubt.
 * 1. Tokens listed on CoinGecko with >= $50k pool liquidity outrank unlisted look-alikes
 *    (unlisted pools can report fake liquidity: we saw "Solana" clones with $2B).
 *    One such token, or one with 10x the liquidity of the next, is picked. Otherwise ask.
 * 2. With no such listed token: pick the only unlisted token with >= $10k liquidity, else ask.
 */
export function pickToken(cands: TokenCandidate[], minListedLiq = 50_000, minDoubt = 10_000): TokenPick {
  if (cands.length === 0) return { kind: "none" };
  const listed = cands.filter((c) => c.listed && c.liquidity_usd >= minListedLiq).sort((a, b) => b.liquidity_usd - a.liquidity_usd);
  if (listed.length === 1 || (listed.length > 1 && listed[0]!.liquidity_usd >= 10 * listed[1]!.liquidity_usd)) {
    return { kind: "picked", token: strip(listed[0]!) };
  }
  if (listed.length > 1) return { kind: "ask", options: listed.slice(0, 4) };
  const serious = cands.filter((c) => c.liquidity_usd >= minDoubt).sort((a, b) => b.liquidity_usd - a.liquidity_usd);
  if (serious.length === 1) return { kind: "picked", token: strip(serious[0]!) };
  return { kind: "ask", options: (serious.length ? serious : cands).slice(0, 4) };
}

function strip(c: TokenCandidate): TokenRef {
  return { mint: c.mint, symbol: c.symbol, name: c.name, coingecko_id: c.coingecko_id ?? null };
}

export interface PoolConsidered {
  address: string;
  name: string;
  dex: string;
  liquidity_usd: number;
  volume_24h_usd: number;
  token_price_usd: number | null;
  deviation_pct: number | null;
  chosen: boolean;
  excluded_reason?: string;
}

export interface PoolSelection {
  pools: PoolRef[];
  considered: PoolConsidered[];
  reference_price: number | null;
  calls: CallRecord[];
}

/** Choose the pools a challenge will be settled on. Called at lock time. */
export async function selectPools(cg: CoinGecko, mint: string, cfg: RuleConfig): Promise<PoolSelection> {
  const calls: CallRecord[] = [];
  const pools = await cg.tokenPools(mint, 30);
  calls.push(pools.call);
  let ref: number | null = null;
  try {
    const pr = await cg.tokenPrice(mint);
    calls.push(pr.call);
    const v = pr.data.data.attributes.token_prices[mint] ?? Object.values(pr.data.data.attributes.token_prices)[0];
    ref = v ? Number(v) : null;
  } catch {
    ref = null;
  }
  return { ...choosePools(pools.data.data, mint, ref, cfg), calls };
}

/** Pure part of pool selection (tested without network). */
export function choosePools(
  raw: GtPool[],
  mint: string,
  ref: number | null,
  cfg: RuleConfig,
): { pools: PoolRef[]; considered: PoolConsidered[]; reference_price: number | null } {
  const considered: PoolConsidered[] = raw.map((p) => {
    const base = mintFromGtId(p.relationships.base_token.data.id);
    const quote = mintFromGtId(p.relationships.quote_token.data.id);
    const side: "base" | "quote" | null = base === mint ? "base" : quote === mint ? "quote" : null;
    const other = side === "base" ? quote : base;
    const price = side === "base" ? num(p.attributes.base_token_price_usd) : side === "quote" ? num(p.attributes.quote_token_price_usd) : null;
    const liq = num(p.attributes.reserve_in_usd) ?? 0;
    const dev = price !== null && ref ? (Math.abs(price - ref) / ref) * 100 : null;
    const row: PoolConsidered = {
      address: p.attributes.address,
      name: p.attributes.name,
      dex: p.relationships.dex.data.id,
      liquidity_usd: liq,
      volume_24h_usd: num(p.attributes.volume_usd.h24) ?? 0,
      token_price_usd: price,
      deviation_pct: dev,
      chosen: false,
    };
    if (!side) row.excluded_reason = "token not in pool";
    else if (!cfg.trusted_quotes.includes(other) || other === mint) row.excluded_reason = "paired with an untrusted asset";
    else if (liq < cfg.min_liquidity_usd) row.excluded_reason = `liquidity below $${cfg.min_liquidity_usd.toLocaleString("en-US")}`;
    else if (dev === null) row.excluded_reason = "no reference price to check against";
    else if (dev > cfg.lock_price_sanity_pct) row.excluded_reason = `price ${dev.toFixed(2)}% away from CoinGecko's aggregated price`;
    (row as PoolConsidered & { _side?: string; _other?: string })._side = side ?? undefined;
    (row as PoolConsidered & { _other?: string })._other = other;
    return row;
  });
  const eligible = considered.filter((c) => !c.excluded_reason).sort((a, b) => b.volume_24h_usd - a.volume_24h_usd);
  const chosen = eligible.slice(0, cfg.max_pools);
  for (const c of eligible.slice(cfg.max_pools)) c.excluded_reason = `not in top ${cfg.max_pools} by 24h volume`;
  const pools: PoolRef[] = chosen.map((c) => {
    c.chosen = true;
    const x = c as PoolConsidered & { _side: "base" | "quote"; _other: string };
    return { address: c.address, dex: c.dex, name: c.name, token_side: x._side, quote_mint: x._other, liquidity_usd_at_lock: Math.round(c.liquidity_usd) };
  });
  for (const c of considered) {
    delete (c as { _side?: string })._side;
    delete (c as { _other?: string })._other;
  }
  return { pools, considered, reference_price: ref };
}

function num(s: string | null | undefined): number | null {
  if (s === null || s === undefined) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export interface SeriesFetch {
  series: PoolSeries[];
  calls: CallRecord[];
  errors: string[];
}

/**
 * Minute candles for each pool covering [from, to). Pages backwards (1000 per call).
 * A pool whose fetch fails gets candles = null.
 */
export async function fetchSeries(cg: CoinGecko, pools: PoolRef[], mint: string, from: number, to: number): Promise<SeriesFetch> {
  const calls: CallRecord[] = [];
  const errors: string[] = [];
  const series: PoolSeries[] = [];
  for (const pool of pools) {
    try {
      const all: Candle[] = [];
      let before = to;
      for (let page = 0; page < 60; page++) {
        const limit = Math.min(1000, Math.max(100, Math.ceil((before - from) / 60) + 5));
        const r = await cg.poolOhlcvMinute(pool.address, mint, before, limit);
        calls.push(r.call);
        const rows = r.data.data.attributes.ohlcv_list ?? [];
        if (rows.length === 0) break;
        all.push(...rows);
        const oldest = Math.min(...rows.map((c) => c[0]));
        if (oldest <= from || rows.length < limit) break;
        before = oldest - 1;
      }
      const uniq = new Map<number, Candle>();
      for (const c of all) if (c[0] < to) uniq.set(c[0], c.map(Number) as Candle);
      series.push({ pool, candles: [...uniq.values()].sort((a, b) => a[0] - b[0]) });
    } catch (e) {
      errors.push(`${pool.address}: ${e instanceof Error ? e.message : String(e)}`);
      series.push({ pool, candles: null });
    }
  }
  return { series, calls, errors };
}

/** Second data path for disputes: CoinGecko's aggregated price near the deadline. */
export async function secondPath(
  cg: CoinGecko,
  token: TokenRef,
  deadline: number,
): Promise<{ points: SecondPathPoint[]; calls: CallRecord[] }> {
  const calls: CallRecord[] = [];
  const points: SecondPathPoint[] = [];
  if (token.coingecko_id) {
    try {
      const r = await cg.marketChartRange(token.coingecko_id, deadline - 2 * 3600, deadline + 2 * 3600);
      calls.push(r.call);
      for (const [ms, price] of r.data.prices ?? []) points.push({ source: "coins_market_chart_range", t: Math.floor(ms / 1000), price });
    } catch {
      /* fall through */
    }
  }
  if (points.length === 0) {
    try {
      const r = await cg.tokenPrice(token.mint);
      calls.push(r.call);
      const v = r.data.data.attributes.token_prices[token.mint];
      if (v) points.push({ source: "onchain_simple_token_price", t: Math.floor(Date.parse(r.call.fetched_at) / 1000), price: Number(v) });
    } catch {
      /* none */
    }
  }
  return { points, calls };
}
