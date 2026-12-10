import { MINTS } from "../src/core/rules";

export const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
export const FAKE_BONK = "DNm9EGAXRHiWL4J1e4xm11s4cTXm2NZwXZHMNcBwtZGv";

/** Fake CoinGecko: price is `px(t)` for every pool; pool 3 can be skewed. */
export function fakeFetch(px: (t: number, pool: string) => number) {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const p = url.pathname;
    const json = (o: unknown) => new Response(JSON.stringify(o), { status: 200 });
    if (p.endsWith("/coins/list")) return json([{ id: "bonk", symbol: "bonk", name: "Bonk", platforms: { solana: BONK } }]);
    if (p.endsWith("/search/pools")) {
      return json({
        data: [
          { id: "x", attributes: { address: "fakepool", name: "BONK / SOL", reserve_in_usd: "12000", base_token_price_usd: "1", quote_token_price_usd: "1", volume_usd: { h24: "1" } }, relationships: { base_token: { data: { id: `solana_${FAKE_BONK}` } }, quote_token: { data: { id: `solana_${MINTS.SOL}` } }, dex: { data: { id: "raydium" } } } },
        ],
        included: [{ id: `solana_${FAKE_BONK}`, type: "token", attributes: { symbol: "BONK", name: "bonkcoin" } }],
      });
    }
    const tokPools = /\/tokens\/([^/]+)\/pools$/.exec(p);
    if (tokPools) {
      const mk = (addr: string, quote: string, liq: string, vol: string) => ({
        id: addr,
        attributes: { address: addr, name: `Bonk / ${quote === MINTS.SOL ? "SOL" : "USDC"}`, reserve_in_usd: liq, base_token_price_usd: String(px(Date.now() / 1000, addr)), quote_token_price_usd: "1", volume_usd: { h24: vol } },
        relationships: { base_token: { data: { id: `solana_${BONK}` } }, quote_token: { data: { id: `solana_${quote}` } }, dex: { data: { id: "orca" } } },
      });
      return json({ data: [mk("pool1", MINTS.USDC, "200000", "90000"), mk("pool2", MINTS.SOL, "180000", "80000"), mk("pool3", MINTS.SOL, "90000", "5000")] });
    }
    if (p.includes("/simple/networks/solana/token_price/")) return json({ data: { attributes: { token_prices: { [BONK]: String(px(Date.now() / 1000, "pool1")) } } } });
    const ohlcv = /\/pools\/([^/]+)\/ohlcv\/minute$/.exec(p);
    if (ohlcv) {
      const before = Number(url.searchParams.get("before_timestamp"));
      const limit = Number(url.searchParams.get("limit"));
      const end = before - (before % 60);
      const rows = [];
      for (let i = 0; i < limit; i++) {
        const t = end - i * 60;
        const c = px(t, ohlcv[1]!);
        rows.push([t, c, c, c, c, 10]);
      }
      return json({ data: { attributes: { ohlcv_list: rows } } });
    }
    if (p.includes("/market_chart/range")) {
      const from = Number(url.searchParams.get("from"));
      const to = Number(url.searchParams.get("to"));
      const prices = [];
      for (let t = from; t <= to; t += 3600) prices.push([t * 1000, px(t, "pool1") * 1.01]);
      return json({ prices });
    }
    return new Response("not found " + p, { status: 404 });
  }) as typeof fetch;
}
