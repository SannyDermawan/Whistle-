/**
 * Point the Telegram bot at the hosted deploy, or back to polling.
 *   npm run webhook            -> setWebhook(PUBLIC_BASE_URL/api/telegram) with TELEGRAM_WEBHOOK_SECRET
 *   npm run webhook -- off     -> deleteWebhook (use before running the local agent with polling)
 * Prints no secrets.
 */
import { loadEnv } from "../src/env";
loadEnv();
import { Api } from "grammy";
import { BOT_COMMANDS, ALLOWED_UPDATES } from "../src/bot/instance";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not set");
const api = new Api(token);

if (process.argv[2] === "off") {
  await api.deleteWebhook({ drop_pending_updates: false });
  console.log("webhook removed; the local agent can poll again");
} else {
  const base = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!base.startsWith("https://")) throw new Error("PUBLIC_BASE_URL must be the https URL of the deploy");
  if (!secret) throw new Error("TELEGRAM_WEBHOOK_SECRET is not set");
  await api.setWebhook(`${base}/api/telegram`, { secret_token: secret, allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false });
  await api.setMyCommands(BOT_COMMANDS);
  const info = await api.getWebhookInfo();
  console.log(`webhook: ${info.url} · pending updates: ${info.pending_update_count}${info.last_error_message ? ` · last error: ${info.last_error_message}` : ""}`);
}
