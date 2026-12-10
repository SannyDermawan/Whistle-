/**
 * Telegram webhook (hosted mode). Telegram POSTs each update here; the secret header proves it came from Telegram.
 * Register it with `npm run webhook` after deploying.
 */
import { webhookCallback } from "grammy";
import { sharedBot } from "@/src/bot/instance";
import { logFailure } from "@/src/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

let handler: ((req: Request) => Promise<Response>) | null = null;

export async function POST(req: Request): Promise<Response> {
  const bot = sharedBot();
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!bot || !secret) return new Response("webhook not configured", { status: 503 });
  if (req.headers.get("x-telegram-bot-api-secret-token") !== secret) return new Response("unauthorized", { status: 401 });
  // Telegram retries on timeout, so give slow updates (CoinGecko + LLM) most of the function's time.
  handler ??= webhookCallback(bot, "std/http", { secretToken: secret, timeoutMilliseconds: 55_000, onTimeout: "return" });
  try {
    return await handler(req);
  } catch (e) {
    // Answer 200 so Telegram does not redeliver an update that fails the same way, and log only the
    // message: grammY errors carry the request context, which includes the bot token.
    const err = (e as { error?: unknown }).error ?? e;
    await logFailure("bot.webhook", null, err instanceof Error ? err.message : "update failed");
    return new Response("ok");
  }
}
