/**
 * Whistle agent process: the autonomous scheduler loop plus (if a token is set) the Telegram bot.
 * State lives in SQLite, so this process can be killed and restarted at any time.
 */
import { loadEnv } from "../env";
loadEnv();

import { tick } from "./service";
import { db, logFailure } from "../db";
import { createBot, notify } from "../bot/bot";
import { contestTick } from "./contest";
import { notifyContests } from "../bot/contests";

const TICK_MS = Number(process.env.TICK_SECONDS || 20) * 1000;

async function main() {
  db();
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const bot = token ? createBot(token) : null;
  console.log(`[whistle] agent up · tick every ${TICK_MS / 1000}s · telegram ${bot ? "on" : "off (TELEGRAM_BOT_TOKEN not set)"}`);

  let running = false;
  const loop = async () => {
    if (running) return;
    running = true;
    try {
      const rep = await tick();
      const n = rep.decided.length + rep.finalized.length + rep.expired.length + rep.retried.length;
      if (n) console.log(`[whistle] tick decided=${rep.decided.length} finalized=${rep.finalized.length} expired=${rep.expired.length} retried=${rep.retried.length}`);
      const kr = await contestTick();
      const kn = kr.opened.length + kr.closed.length + kr.decided.length + kr.finalized.length;
      if (kn) console.log(`[whistle] contests opened=${kr.opened.length} closed=${kr.closed.length} decided=${kr.decided.length} finalized=${kr.finalized.length}`);
      if (bot) {
        await notify(bot);
        await notifyContests(bot);
      }
    } catch (e) {
      logFailure("tick", null, e);
      console.error("[whistle] tick failed:", e instanceof Error ? e.message : e);
    } finally {
      db().prepare("INSERT INTO heartbeat (name, at) VALUES ('agent', ?) ON CONFLICT(name) DO UPDATE SET at = excluded.at").run(new Date().toISOString());
      running = false;
    }
  };
  await loop();
  const timer = setInterval(loop, TICK_MS);

  if (bot) {
    await bot.api.setMyCommands([
      { command: "whistle", description: "Start a price challenge" },
      { command: "board", description: "Group leaderboard" },
      { command: "guess", description: "Enter the open community contest" },
      { command: "contest", description: "Admins: start a funded price contest" },
      { command: "tz", description: "Set this group's time zone" },
      { command: "link", description: "Link a Solana wallet" },
      { command: "help", description: "How Whistle works" },
    ]);
    void bot.start({ allowed_updates: ["message", "callback_query"], drop_pending_updates: false });
  }

  const stop = async () => {
    clearInterval(timer);
    if (bot) await bot.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
