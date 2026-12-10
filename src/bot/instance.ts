/** One grammY Bot per process (webhook route and cron route share it). Null when no token is set. */
import type { Bot } from "grammy";
import { createBot } from "./bot";

type G = typeof globalThis & { __whistleBot?: Bot | null };

export function sharedBot(): Bot | null {
  const g = globalThis as G;
  if (g.__whistleBot === undefined) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    g.__whistleBot = token ? createBot(token) : null;
  }
  return g.__whistleBot;
}

export const BOT_COMMANDS = [
  { command: "whistle", description: "Start a price challenge" },
  { command: "board", description: "Group leaderboard" },
  { command: "guess", description: "Enter the open community contest" },
  { command: "contest", description: "Admins: start a funded price contest" },
  { command: "tz", description: "Set this group's time zone" },
  { command: "link", description: "Link a Solana wallet" },
  { command: "help", description: "How Whistle works" },
];

export const ALLOWED_UPDATES = ["message", "callback_query"] as const;
