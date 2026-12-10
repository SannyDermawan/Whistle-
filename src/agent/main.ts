/**
 * Whistle agent process (self-hosted mode): the scheduler loop plus Telegram long polling.
 * Hosted mode (Vercel) runs the same pass from app/api/cron and takes Telegram updates on app/api/telegram.
 * State lives in the database, so this process can be killed and restarted at any time.
 */
import { loadEnv } from "../env";
loadEnv();

import { createBot } from "../bot/bot";
import { BOT_COMMANDS, ALLOWED_UPDATES } from "../bot/instance";
import { runCycle } from "./cycle";

const TICK_MS = Number(process.env.TICK_SECONDS || 20) * 1000;

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const bot = token ? createBot(token) : null;
  // A registered webhook means a hosted deploy owns the bot; polling would delete it. Run the scheduler only.
  const hook = bot ? (await bot.api.getWebhookInfo()).url : "";
  const polling = !!bot && !hook;
  console.log(
    `[whistle] agent up · tick every ${TICK_MS / 1000}s · telegram ${!bot ? "off (TELEGRAM_BOT_TOKEN not set)" : polling ? "polling" : "webhook is set, not polling"}`,
  );

  let running = false;
  const loop = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runCycle(bot);
      if (r.error) console.error("[whistle] tick failed:", r.error);
      else if (r.decided + r.finalized + r.expired + r.retried + r.contests)
        console.log(`[whistle] tick decided=${r.decided} finalized=${r.finalized} expired=${r.expired} retried=${r.retried} contests=${r.contests}`);
    } finally {
      running = false;
    }
  };
  await loop();
  const timer = setInterval(loop, TICK_MS);

  if (bot && polling) {
    await bot.api.setMyCommands(BOT_COMMANDS);
    void bot.start({ allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false });
  }

  const stop = async () => {
    clearInterval(timer);
    if (bot && polling) await bot.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
