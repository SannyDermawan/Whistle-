/**
 * CoinGecko API client with rate limiting, retries, a SQLite cache and an evidence record for every call.
 *
 * Modes (from env):
 *   pro    COINGECKO_API_KEY + COINGECKO_PLAN=pro   -> https://pro-api.coingecko.com/api/v3   (Analyst/Lite)
 *   demo   COINGECKO_API_KEY + COINGECKO_PLAN=demo  -> https://api.coingecko.com/api/v3       (Demo key)
 *   public no key: onchain via GeckoTerminal's public API (CoinGecko's onchain API), coins via keyless CoinGecko.
 * The key is sent in a header and never written to evidence, logs or the cache key.
 */
import { createHash } from "node:crypto";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// Node tries IPv6 and IPv4 with only 250 ms per address by default; on slow links every attempt
// times out ("fetch failed", ETIMEDOUT). Give each attempt 3 s.
setDefaultAutoSelectFamilyAttemptTimeout(3000);
import type { Candle } from "./engine";

export type CgMode = "pro" | "demo" | "public";

export interface CallRecord {
  endpoint: string; // path template, e.g. /onchain/networks/solana/pools/{pool}/ohlcv/minute
  url: string; // full URL without the key
  params: Record<string, string | number | boolean>;
  fetched_at: string;
  status: number;
  sha256: string;
  cached: boolean;
}

export interface CgResult<T> {
  data: T;
  call: CallRecord;
}

export interface CacheStore {
  get(key: string): Promise<{ body: string; status: number; fetched_at: string } | undefined> | { body: string; status: number; fetched_at: string } | undefined;
  set(key: string, body: string, status: number, fetchedAt: string, ttlSec: number): Promise<void> | void;
}

export class CgError extends Error {
  constructor(
    message: string,
    public status: number,
    public call?: CallRecord,
  ) {
    super(message);
  }
}

const RATE_PER_MIN: Record<CgMode, number> = { pro: 450, demo: 90, public: 10 };

export class CoinGecko {
  readonly mode: CgMode;
  private key?: string;
  private stamps: number[] = [];
  private fetchImpl: typeof fetch;

  constructor(
    opts: { mode?: CgMode; key?: string; cache?: CacheStore; fetchImpl?: typeof fetch; ratePerMin?: number } = {},
  ) {
    const key = opts.key ?? process.env.COINGECKO_API_KEY ?? undefined;
    const plan = (process.env.COINGECKO_PLAN ?? "").toLowerCase();
    this.mode = opts.mode ?? (key ? (plan === "demo" ? "demo" : "pro") : "public");
    this.key = key || undefined;
    this.cache = opts.cache;
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.rate = opts.ratePerMin ?? RATE_PER_MIN[this.mode];
  }
  private cache?: CacheStore;
  private rate: number;

  get label(): string {
    return this.mode === "pro" ? "CoinGecko Pro API" : this.mode === "demo" ? "CoinGecko Demo API" : "CoinGecko public API (keyless)";
  }

  private base(kind: "coins" | "onchain"): string {
    if (this.mode === "pro") return kind === "coins" ? "https://pro-api.coingecko.com/api/v3" : "https://pro-api.coingecko.com/api/v3/onchain";
    if (this.mode === "demo") return kind === "coins" ? "https://api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3/onchain";
    return kind === "coins" ? "https://api.coingecko.com/api/v3" : "https://api.geckoterminal.com/api/v2";
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { accept: "application/json", "user-agent": "whistle-referee/0.1" };
    if (this.key && this.mode === "pro") h["x-cg-pro-api-key"] = this.key;
    if (this.key && this.mode === "demo") h["x-cg-demo-api-key"] = this.key;
    return h;
  }

  private async throttle(): Promise<void> {
    for (;;) {
      const now = Date.now();
      this.stamps = this.stamps.filter((t) => now - t < 60_000);
      if (this.stamps.length < this.rate) {
        this.stamps.push(now);
        return;
      }
      await sleep(60_000 - (now - this.stamps[0]!) + 50);
    }
  }

  /**
   * GET with cache. ttlSec = 0 disables caching. Immutable historical data can use a long TTL.
   */
  async get<T>(
    kind: "coins" | "onchain",
    endpoint: string,
    path: string,
    params: Record<string, string | number | boolean> = {},
    ttlSec = 30,
  ): Promise<CgResult<T>> {
    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const url = `${this.base(kind)}${path}${qs ? "?" + qs : ""}`;
    const cacheKey = `${this.mode}:${url}`;
    if (ttlSec > 0 && this.cache) {
      const hit = await this.cache.get(cacheKey);
      if (hit) {
        const call: CallRecord = {
          endpoint,
          url,
          params,
          fetched_at: hit.fetched_at,
          status: hit.status,
          sha256: sha(hit.body),
          cached: true,
        };
        return { data: JSON.parse(hit.body) as T, call };
      }
    }
    let lastErr: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      await this.throttle();
      const fetchedAt = new Date().toISOString();
      try {
        const res = await this.fetchImpl(url, { headers: this.headers(), signal: AbortSignal.timeout(20_000) });
        const body = await res.text();
        const call: CallRecord = { endpoint, url, params, fetched_at: fetchedAt, status: res.status, sha256: sha(body), cached: false };
        if (res.status === 429 || res.status >= 500) {
          lastErr = new CgError(`CoinGecko ${res.status} on ${endpoint}`, res.status, call);
          await sleep(backoff(attempt, res.headers.get("retry-after")));
          continue;
        }
        if (!res.ok) throw new CgError(`CoinGecko ${res.status} on ${endpoint}: ${body.slice(0, 160)}`, res.status, call);
        if (ttlSec > 0 && this.cache) await this.cache.set(cacheKey, body, res.status, fetchedAt, ttlSec);
        return { data: JSON.parse(body) as T, call };
      } catch (e) {
        if (e instanceof CgError && e.status < 500 && e.status !== 429) throw e;
        lastErr = e;
        await sleep(backoff(attempt, null));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  // ---------- endpoints ----------

  search(query: string) {
    return this.get<{ coins: Array<{ id: string; name: string; symbol: string; market_cap_rank: number | null; thumb: string }> }>(
      "coins",
      "/search",
      "/search",
      { query },
      3600,
    );
  }

  coinsListWithPlatforms() {
    return this.get<Array<{ id: string; symbol: string; name: string; platforms: Record<string, string> }>>(
      "coins",
      "/coins/list",
      "/coins/list",
      { include_platform: true },
      24 * 3600,
    );
  }

  searchPools(query: string) {
    return this.get<GtList<GtPool>>("onchain", "/onchain/search/pools", "/search/pools",{ query, network: "solana", include: "base_token,quote_token" }, 300);
  }

  tokenPools(mint: string, ttl = 60) {
    return this.get<GtList<GtPool>>(
      "onchain",
      "/onchain/networks/solana/tokens/{mint}/pools",
      `/networks/solana/tokens/${mint}/pools`,
      { page: 1 },
      ttl,
    );
  }

  tokenInfo(mint: string) {
    return this.get<{ data: { attributes: Record<string, unknown> } }>(
      "onchain",
      "/onchain/networks/solana/tokens/{mint}/info",
      `/networks/solana/tokens/${mint}/info`,
      {},
      3600,
    );
  }

  tokenPrice(mint: string) {
    return this.get<{ data: { attributes: { token_prices: Record<string, string | null> } } }>(
      "onchain",
      "/onchain/simple/networks/solana/token_price/{mint}",
      `/simple/networks/solana/token_price/${mint}`,
      {},
      0,
    );
  }

  /** One page of minute candles ending at or before `before` (unix sec), for `tokenMint`'s side of the pool. */
  poolOhlcvMinute(pool: string, tokenMint: string, before: number, limit = 1000) {
    // Historical pages (ending more than 15 minutes ago) never change: cache them for a day.
    const immutable = before < Date.now() / 1000 - 900;
    return this.get<{ data: { attributes: { ohlcv_list: Candle[] } } }>(
      "onchain",
      "/onchain/networks/solana/pools/{pool}/ohlcv/minute",
      `/networks/solana/pools/${pool}/ohlcv/minute`,
      { aggregate: 1, before_timestamp: before, limit, currency: "usd", token: tokenMint },
      immutable ? 86_400 : 0,
    );
  }

  marketChartRange(coinId: string, from: number, to: number) {
    return this.get<{ prices: Array<[number, number]> }>(
      "coins",
      "/coins/{id}/market_chart/range",
      `/coins/${coinId}/market_chart/range`,
      { vs_currency: "usd", from, to },
      to < Date.now() / 1000 - 3600 ? 86_400 : 0,
    );
  }
}

export interface GtList<T> {
  data: T[];
  included?: Array<{ id: string; type: string; attributes: Record<string, unknown> }>;
}

export interface GtPool {
  id: string;
  attributes: {
    address: string;
    name: string;
    reserve_in_usd: string | null;
    base_token_price_usd: string | null;
    quote_token_price_usd: string | null;
    volume_usd: { h24: string | null };
    pool_created_at?: string;
  };
  relationships: {
    base_token: { data: { id: string } };
    quote_token: { data: { id: string } };
    dex: { data: { id: string } };
  };
}

export function mintFromGtId(id: string): string {
  return id.replace(/^solana_/, "");
}

function sha(s: string): string {
  return createHash("sha256").update(s).digest("hex");
}

function backoff(attempt: number, retryAfter: string | null): number {
  const ra = retryAfter ? Number(retryAfter) * 1000 : 0;
  return Math.max(ra, Math.min(65_000, 4000 * 2 ** attempt + Math.random() * 300));
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** SQL-backed cache (the app's database: libSQL file locally, Turso when hosted). */
export function sqlCache(db: {
  get: <T>(sql: string, ...args: Array<string | number>) => Promise<T | undefined>;
  run: (sql: string, ...args: Array<string | number>) => Promise<unknown>;
}): CacheStore {
  return {
    async get(key) {
      const row = await db.get<{ body: string; status: number; fetched_at: string; expires_at: number }>(
        "SELECT body, status, fetched_at, expires_at FROM http_cache WHERE key = ?",
        key,
      );
      if (!row || row.expires_at < Date.now() / 1000) return undefined;
      return row;
    },
    async set(key, body, status, fetchedAt, ttlSec) {
      await db.run("INSERT OR REPLACE INTO http_cache (key, body, status, fetched_at, expires_at) VALUES (?,?,?,?,?)", key, body, status, fetchedAt, Math.floor(Date.now() / 1000) + ttlSec);
    },
  };
}
