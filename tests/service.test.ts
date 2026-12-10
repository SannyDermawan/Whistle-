import { beforeAll, describe, expect, it } from "vitest";
process.env.WHISTLE_DB = ":memory:";
delete process.env.ANTHROPIC_API_KEY;

import { CoinGecko } from "../src/core/coingecko";
import * as svc from "../src/agent/service";
import { getChallenge, getEvidence } from "../src/agent/store";
import { leaderboard } from "../src/agent/points";
import { MINTS } from "../src/core/rules";

import { fakeFetch, BONK } from "./fake-cg";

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
    let row = (await getChallenge(id))!;
    expect(row.deadline_utc).toBe("2026-12-11T13:00:00.000Z"); // Fri 20:00 WIB

    expect((await svc.setPoints(id, andi, 25)).ok).toBe(true);
    expect((await svc.accept(id, andi, now)).ok).toBe(false); // can't take own side
    expect((await svc.accept(id, budi, now)).ok).toBe(true);
    row = (await getChallenge(id))!;
    expect(row.status).toBe("LOCKED");
    expect(row.terms_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(row.terms_json!).pools.length).toBe(3);

    // before deadline + delay: nothing happens
    let rep = await svc.tick(Date.parse("2026-12-11T13:01:00Z"));
    expect(rep.decided).toEqual([]);
    rep = await svc.tick(Date.parse("2026-12-11T13:04:00Z"));
    expect(rep.decided).toEqual([id]);
    row = (await getChallenge(id))!;
    expect(row.status).toBe("DECIDED");
    const v = JSON.parse(row.verdict_json!);
    expect(v.verdict.outcome).toBe("WIN_A");
    expect(v.explanation_source).toBe("template");
    expect((await getEvidence(id)).some((e) => e.kind === "fetch")).toBe(true);

    // second tick is idempotent
    rep = await svc.tick(Date.parse("2026-12-11T13:05:00Z"));
    expect(rep.decided).toEqual([]);

    // dispute: only the loser
    expect((await svc.dispute(id, andi, Date.parse("2026-12-11T13:10:00Z"))).ok).toBe(false);
    expect((await svc.dispute(id, budi, Date.parse("2026-12-11T13:10:00Z"))).ok).toBe(true);
    row = (await getChallenge(id))!;
    expect(row.status).toBe("FINAL");
    expect(JSON.parse(row.final_json!).outcome).toBe("WIN_A"); // 1% apart -> upheld
    const board = await leaderboard("chat1");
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
    const v = JSON.parse((await getChallenge(r.id))!.verdict_json!);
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
