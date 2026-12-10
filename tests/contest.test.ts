import { beforeAll, describe, expect, it } from "vitest";
process.env.WHISTLE_DB = ":memory:";

import { CoinGecko } from "../src/core/coingecko";
import * as svc from "../src/agent/service";
import * as k from "../src/agent/contest";
import { run } from "../src/db";
import { fakeFetch } from "./fake-cg";

const org = { tg_id: "1", username: "organizer" };
const users = [
  { tg_id: "11", username: "a" },
  { tg_id: "12", username: "b" },
  { tg_id: "13", username: "c" },
];
const W = "BwdPCwA2SFrE5s4yRJRXKcWsNoGtKjAXn6bbgAAf2q5F";
const now = Date.parse("2026-12-10T03:00:00Z"); // Thu 10:00 WIB

describe("rankEntries", () => {
  it("closest guess wins and ties go to the earliest entry", () => {
    const e = (tg: string, guess: string) => ({ contest_id: "x", tg_id: tg, username: tg, guess, wallet: W, created_at: "" });
    const r = k.rankEntries([e("late", "105"), e("early", "95"), e("far", "120")], 100);
    // "late" and "early" are both 5% off; list order is entry order, so the first entered wins the tie
    expect(r.map((x) => x.tg_id)).toEqual(["late", "early", "far"]);
    const tie = k.rankEntries([e("first", "105"), e("second", "95")], 100);
    expect(tie[0]!.tg_id).toBe("first");
    expect(tie[0]!.error_pct).toBeCloseTo(5);
  });
});

describe("community contest lifecycle", () => {
  beforeAll(() => {
    svc.setChain(null);
    svc.setCoinGecko(new CoinGecko({ mode: "public", fetchImpl: fakeFetch(() => 0.0000311), ratePerMin: 100000 }));
  });

  it("refuses bad setups", async () => {
    expect((await k.createContest("g1", org, "/contest BONK Friday 20:00 WIB", now)).ok).toBe(false); // no prize
    expect((await k.createContest("g1", org, "BONK in 30 minutes prize 1 SOL", now)).ok).toBe(false); // too soon
    expect((await k.createContest("g1", org, "BONK Friday prize 1 SOL", now)).ok).toBe(false); // no time
  });

  it("runs create -> entries -> settle -> final with the closest guess winning", async () => {
    const r = await k.createContest("g1", org, "BONK Friday 20:00 WIB prize 0,5 SOL", now);
    expect(r.ok).toBe(true);
    const id = (r as { id: string }).id;
    let c = (await k.getContest(id))!;
    expect(c.status).toBe("AWAITING_FUNDS");
    expect(c.prize_lamports).toBe(500_000_000);
    expect(c.deadline_utc).toBe("2026-12-11T13:00:00.000Z");
    expect(c.entries_close_utc).toBe("2026-12-11T12:00:00.000Z");
    // entries are refused until the escrow is funded
    expect((await k.enter(id, users[0]!, "0.00003", W, now)).ok).toBe(false);
    await run("UPDATE contests SET status = 'OPEN', organizer_wallet = ? WHERE id = ?", W, id);
    expect((await k.enter(id, users[0]!, "0.000030", W, now + 1000)).ok).toBe(true);
    expect((await k.enter(id, users[1]!, "0,0000312", W, now + 2000)).ok).toBe(true);
    expect((await k.enter(id, users[2]!, "0.0000350", W, now + 3000)).ok).toBe(true);
    expect((await k.enter(id, users[0]!, "0.0000311", W, now + 4000)).reason).toMatch(/already/);
    expect((await k.enter(id, { tg_id: "99", username: null }, "0.0000311", null, now)).reason).toMatch(/wallet/);
    expect((await k.enter(id, org, "0.0000311", W, now)).ok).toBe(false);

    const D = Date.parse(c.deadline_utc);
    await k.contestTick(D - 30 * 60000); // entries closed
    expect((await k.getContest(id))!.status).toBe("CLOSED");
    await k.contestTick(D + 4 * 60000); // settled
    c = (await k.getContest(id))!;
    expect(c.status).toBe("DECIDED");
    const v = JSON.parse(c.verdict_json!) as k.ContestVerdict;
    expect(v.outcome).toBe("WINNER");
    expect(v.winner!.tg_id).toBe("12");
    expect(v.price).toBeCloseTo(0.0000311, 10);
    // still inside the dispute window
    await k.contestTick(D + 30 * 60000);
    expect((await k.getContest(id))!.status).toBe("DECIDED");
    await k.contestTick(D + 70 * 60000);
    c = (await k.getContest(id))!;
    expect(c.status).toBe("FINAL");
    expect(JSON.parse(c.final_json!).outcome).toBe("PAY_WINNER");
  });

  it("refunds the organizer when nobody enters", async () => {
    const r = await k.createContest("g2", org, "BONK Friday 20:00 WIB prize 0.1 SOL", now);
    const id = (r as { id: string }).id;
    await run("UPDATE contests SET status = 'OPEN', organizer_wallet = ? WHERE id = ?", W, id);
    const D = Date.parse((await k.getContest(id))!.deadline_utc);
    await k.contestTick(D - 30 * 60000);
    await k.contestTick(D + 4 * 60000);
    await k.contestTick(D + 5 * 60000);
    const c = (await k.getContest(id))!;
    expect(c.status).toBe("FINAL");
    expect(JSON.parse(c.final_json!).outcome).toBe("REFUND");
  });
});
