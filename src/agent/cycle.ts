/**
 * One scheduler pass: decide due challenges, run contests, post Telegram notices, write the heartbeat.
 * Shared by the long-running agent (src/agent/main.ts) and the hosted cron route (app/api/cron).
 * Every step is idempotent, so overlapping or repeated passes are safe.
 */
import type { Bot } from "grammy";
import { logFailure, run } from "../db";
import { tick } from "./service";
import { contestTick } from "./contest";
import { notify } from "../bot/bot";
import { notifyContests } from "../bot/contests";

export interface CycleReport {
  decided: number;
  finalized: number;
  expired: number;
  retried: number;
  contests: number;
  notices: number;
  error?: string;
}

export async function runCycle(bot: Bot | null): Promise<CycleReport> {
  const rep: CycleReport = { decided: 0, finalized: 0, expired: 0, retried: 0, contests: 0, notices: 0 };
  try {
    const r = await tick();
    rep.decided = r.decided.length;
    rep.finalized = r.finalized.length;
    rep.expired = r.expired.length;
    rep.retried = r.retried.length;
    const kr = await contestTick();
    rep.contests = kr.opened.length + kr.closed.length + kr.decided.length + kr.finalized.length;
    if (bot) {
      rep.notices += await notify(bot);
      await notifyContests(bot);
    }
  } catch (e) {
    await logFailure("tick", null, e);
    rep.error = e instanceof Error ? e.message : String(e);
  } finally {
    await run("INSERT INTO heartbeat (name, at) VALUES ('agent', ?) ON CONFLICT(name) DO UPDATE SET at = excluded.at", new Date().toISOString()).catch(() => {});
  }
  return rep;
}
