import { beforeAll, describe, expect, it } from "vitest";
process.env.WHISTLE_DB = ":memory:";
delete process.env.ANTHROPIC_API_KEY;

import { CoinGecko } from "../src/core/coingecko";
import * as svc from "../src/agent/service";
import { getChallenge, getEvidence } from "../src/agent/store";
import { leaderboard } from "../src/agent/points";
import { MINTS } from "../src/core/rules";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const FAKE_BONK = "DNm9EGAXRHiWL4J1e4xm11s4cTXm2NZwXZHMNcBwtZGv";

/** Fake CoinGecko: price is `px(t)` for every pool; pool 3 can be skewed. */
function fakeFetch(px: (t: number, pool: string) => number) {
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

const andi = { tg_id: "100", username: "andi" };
const budi = { tg_id: "200", username: "budi" };

describe("challenge lifecycle", () => {
  beforeAll(() => {
    svc.setChain(null);
  });

  it("parses, asks the missing question, opens, locks, decides, finalizes", async () => {
    svc.setCoinGecko(new CoinGecko({ mode: "public", fetchImpl: fakeFetch(() => 0.0000311), ratePerMin: 100000 }));
    const now = Date.parse("2026-12-10T03:00:00Z");
    const r1 = await svc.createChallenge("chat1", andi, "BONK tembus 0,00003 hari Jumat jam 8 malam WIB", now);
    expect(r1.kind).toBe("question");
    if (r1.kind !== "question") return;
    expect(r1.key).toBe("mode");
    const r2 = await svc.answerQuestion(r1.id, andi, "mode", "at", now);
    expect(r2.kind).toBe("open");
    const id = r1.id;
    let row = getChallenge(id)!;
    expect(row.deadline_utc).toBe("2026-12-11T13:00:00.000Z"); // Fri 20:00 WIB

    expect(svc.setPoints(id, andi, 25).ok).toBe(true);
    expect((await svc.accept(id, andi, now)).ok).toBe(false); // can't take own side
    expect((await svc.accept(id, budi, now)).ok).toBe(true);
    row = getChallenge(id)!;
    expect(row.status).toBe("LOCKED");
    expect(row.terms_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(row.terms_json!).pools.length).toBe(3);

    // before deadline + delay: nothing happens
    let rep = await svc.tick(Date.parse("2026-12-11T13:01:00Z"));
    expect(rep.decided).toEqual([]);
    rep = await svc.tick(Date.parse("2026-12-11T13:04:00Z"));
    expect(rep.decided).toEqual([id]);
    row = getChallenge(id)!;
    expect(row.status).toBe("DECIDED");
    const v = JSON.parse(row.verdict_json!);
    expect(v.verdict.outcome).toBe("WIN_A");
    expect(v.explanation_source).toBe("template");
    expect(getEvidence(id).some((e) => e.kind === "fetch")).toBe(true);

    // second tick is idempotent
    rep = await svc.tick(Date.parse("2026-12-11T13:05:00Z"));
    expect(rep.decided).toEqual([]);

    // dispute: only the loser
    expect((await svc.dispute(id, andi, Date.parse("2026-12-11T13:10:00Z"))).ok).toBe(false);
    expect((await svc.dispute(id, budi, Date.parse("2026-12-11T13:10:00Z"))).ok).toBe(true);
    row = getChallenge(id)!;
    expect(row.status).toBe("FINAL");
    expect(JSON.parse(row.final_json!).outcome).toBe("WIN_A"); // 1% apart -> upheld
    const board = leaderboard("chat1");
    expect(board.find((b) => b.tg_id === "100")?.points).toBe(25);
    expect(board.find((b) => b.tg_id === "200")?.points).toBe(-25);
  });

  it("asks which time zone when none is given and the group has none", async () => {
    svc.setCoinGecko(new CoinGecko({ mode: "public", fetchImpl: fakeFetch(() => 0.0000311), ratePerMin: 100000 }));
    const now = Date.parse("2026-12-10T03:00:00Z");
    const r = await svc.createChallenge("chat2", andi, "BONK above 0.00003 on Friday at 8pm", now);
    expect(r.kind).toBe("question");
    if (r.kind === "question") expect(r.key).toBe("tz");
  });

  it("turns a one-pool spike into NO CONTEST", async () => {
    const D = Date.parse("2026-12-12T13:00:00Z") / 1000;
    svc.setCoinGecko(
      new CoinGecko({
        mode: "public",
        fetchImpl: fakeFetch((t, pool) => (pool === "pool3" && t === D - 120 ? 0.0001 : 0.0000311)),
        ratePerMin: 100000,
      }),
    );
    const now = Date.parse("2026-12-10T03:00:00Z");
    const r = await svc.createChallenge("chat3", andi, "BONK closes above 0.00003 on 2026-12-12 20:00 WIB", now);
    expect(r.kind).toBe("open");
    await svc.accept(r.id, budi, now);
    await svc.tick(D * 1000 + 4 * 60000);
    const v = JSON.parse(getChallenge(r.id)!.verdict_json!);
    expect(v.verdict.outcome).toBe("NO_CONTEST");
    expect(v.verdict.no_contest.code).toBe("spike");
  });

  it("expires an open challenge nobody takes", async () => {
    svc.setCoinGecko(new CoinGecko({ mode: "public", fetchImpl: fakeFetch(() => 0.0000311), ratePerMin: 100000 }));
    const now = Date.parse("2026-12-10T03:00:00Z");
    const r = await svc.createChallenge("chat4", andi, "BONK closes above 0.00003 on 2026-12-12 20:00 WIB", now);
    const rep = await svc.tick(Date.parse("2026-12-12T12:55:00Z"));
    expect(rep.expired).toContain(r.id);
  });

  it("rejects a sentence without a claim", async () => {
    const r = await svc.createChallenge("chat5", andi, "gm everyone", Date.now());
    expect(r.kind).toBe("rejected");
  });
});
