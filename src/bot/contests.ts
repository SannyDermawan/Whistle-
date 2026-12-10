/** Telegram side of community contests: /contest, /guess, dispute button, notifications. */
import { InlineKeyboard, type Bot, type Context } from "grammy";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { logFailure, all } from "../db";
import * as k from "../agent/contest";
import { getUser, outboxClaim, outboxRelease } from "../agent/store";
import { explorerTx } from "../solana/client";
import { fmtUsd } from "../core/explain";
import { esc, isPublicUrl } from "./cards";

const HTML = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };
const base = () => (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
export const contestUrl = (id: string) => `${base()}/k/${id}`;
const sol = (l: number) => `${l / LAMPORTS_PER_SOL} SOL`;

function linkKb(id: string, label: string): InlineKeyboard | undefined {
  return isPublicUrl() ? new InlineKeyboard().url(label, contestUrl(id)) : undefined;
}

function linkText(id: string): string {
  return isPublicUrl() ? "" : `\n${contestUrl(id)}`;
}

export async function contestCard(c: k.ContestRow): Promise<string> {
  const t = k.contestTerms(c);
  const n = (await k.entries(c.id)).length;
  return [
    `<b>WHISTLE · Community contest</b>  <code>#${c.id.slice(-6)}</code>`,
    "",
    `<b>Guess:</b> ${esc(t.token.name)} (${esc(t.token.symbol)}) price in USD at ${esc(t.title.replace(/^.* on /, ""))}`,
    `<b>Prize:</b> ${sol(c.prize_lamports)}, held in a Solana escrow, paid to the closest guess`,
    `<b>Entry:</b> free · one guess per person · <code>/guess &lt;price in USD&gt;</code> (needs a wallet linked with /link)`,
    `<b>Entries close:</b> ${c.entries_close_utc.slice(0, 16).replace("T", " ")} UTC`,
    `<b>Settled by:</b> rule v1 median of 1-minute closes across ${t.pools.length} pools. No contest or no entries refunds the organizer.`,
    n ? `<i>${n} entr${n === 1 ? "y" : "ies"} so far</i>` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

async function isAdmin(ctx: Context): Promise<boolean> {
  if (!ctx.chat || !ctx.from) return false;
  if (ctx.chat.type === "private") return true;
  try {
    const m = await ctx.api.getChatMember(ctx.chat.id, ctx.from.id);
    return m.status === "creator" || m.status === "administrator";
  } catch {
    return false;
  }
}

export function registerContests(bot: Bot): void {
  bot.command("contest", async (ctx) => {
    if (!ctx.chat || !ctx.from) return;
    if (!(await isAdmin(ctx))) return void (await ctx.reply("Only group admins can start a community contest."));
    await ctx.replyWithChatAction("typing");
    const r = await k.createContest(String(ctx.chat.id), { tg_id: String(ctx.from.id), username: ctx.from.username ?? null }, ctx.match);
    if (!r.ok) return void (await ctx.reply(esc(r.reason), HTML));
    const c = (await k.getContest(r.id))!;
    await ctx.reply(
      `${await contestCard(c)}\n\n<b>Next:</b> the organizer funds the prize from their own wallet. Entries open once the escrow holds it.${linkText(r.id)}`,
      { ...HTML, reply_markup: linkKb(r.id, "Fund the prize ↗") },
    );
  });

  bot.command("guess", async (ctx) => {
    if (!ctx.chat || !ctx.from) return;
    const c = await k.latestOpenContest(String(ctx.chat.id));
    if (!c) return void (await ctx.reply("No open contest in this group."));
    const wallet = (await getUser(String(ctx.from.id)))?.wallet ?? null;
    const r = await k.enter(c.id, { tg_id: String(ctx.from.id), username: ctx.from.username ?? null }, ctx.match.trim(), wallet);
    await ctx.reply(r.ok ? `Entered: <b>${esc(ctx.match.trim())}</b> for ${esc(c.title)}. Good luck.` : esc(r.reason ?? "Not accepted."), {
      ...HTML,
      reply_parameters: { message_id: ctx.message!.message_id, allow_sending_without_reply: true },
    });
  });

  bot.callbackQuery(/^k:d:([0-9a-z]+)$/, async (ctx) => {
    if (!ctx.from) return;
    await ctx.answerCallbackQuery({ text: "Checking a second data path…" });
    const r = await k.disputeContest(ctx.match[1]!, { tg_id: String(ctx.from.id), username: ctx.from.username ?? null });
    if (!r.ok) await ctx.reply(esc(r.reason ?? "Dispute not accepted."), HTML);
  });
}

/** Restart-safe contest notifications, same outbox as challenges. */
export async function notifyContests(bot: Bot): Promise<number> {
  const since = new Date(Date.now() - 48 * 3600e3).toISOString();
  const rows = (await all("SELECT * FROM contests WHERE status IN ('OPEN','CLOSED','DECIDED','DISPUTED','FINAL','EXPIRED') AND updated_at > ?", since)) as unknown as k.ContestRow[];
  let sent = 0;
  for (const c of rows) {
    const chat = Number(c.chat_id);
    if (!Number.isFinite(chat)) continue;
    const jobs: Array<[string, () => Promise<unknown>]> = [];
    if (c.status !== "EXPIRED") jobs.push(["c_open", async () => bot.api.sendMessage(chat, `${await contestCard(c)}\n\n<b>Entries are open.</b> The prize is in escrow.${linkText(c.id)}`, { ...HTML, reply_markup: linkKb(c.id, "Contest page ↗") })]);
    if (c.status === "EXPIRED") jobs.push(["c_expired", () => bot.api.sendMessage(chat, `Contest ${esc(c.title)} was never funded and has expired.`, HTML)]);
    if (["CLOSED", "DECIDED", "DISPUTED", "FINAL"].includes(c.status)) {
      jobs.push(["c_closed", async () => bot.api.sendMessage(chat, `Entries closed for <b>${esc(c.title)}</b>: ${(await k.entries(c.id)).length} guesses. Result about 3 minutes after the deadline.`, HTML)]);
    }
    if (c.verdict_json) {
      const v = JSON.parse(c.verdict_json) as k.ContestVerdict;
      const lines =
        v.outcome === "WINNER"
          ? [
              `<b>WHISTLE · Contest result</b>  <code>#${c.id.slice(-6)}</code>`,
              `Price at the deadline: <b>${fmtUsd(v.price!)}</b>`,
              `Closest guess: ${v.winner!.username ? "@" + esc(v.winner!.username) : "a member"} with ${esc(v.winner!.guess)} (${v.winner!.error_pct.toFixed(2)}% off)`,
              ...v.ranking.slice(1, 4).map((r, i) => `${i + 2}. ${r.username ? "@" + esc(r.username) : "member"} ${esc(r.guess)} (${r.error_pct.toFixed(2)}%)`),
              "",
              `<i>Entrants can dispute within 60 minutes. Then the escrow pays ${sol(c.prize_lamports)}.</i>`,
              "<i>Data by CoinGecko API (GeckoTerminal onchain pools).</i>",
            ]
          : [`<b>WHISTLE · Contest result</b>  <code>#${c.id.slice(-6)}</code>`, `<b>No contest.</b> ${esc(v.no_contest?.detail ?? "")} ${esc(v.reason ?? "")}`];
      const kb = new InlineKeyboard();
      if (v.outcome === "WINNER" && c.status === "DECIDED") kb.text("Dispute", `k:d:${c.id}`);
      if (isPublicUrl()) kb.url("Contest page ↗", contestUrl(c.id));
      jobs.push(["c_verdict", () => bot.api.sendMessage(chat, lines.join("\n") + linkText(c.id), { ...HTML, reply_markup: kb })]);
    }
    if (c.pay_tx || c.refund_tx) {
      const sig = (c.pay_tx ?? c.refund_tx)!;
      jobs.push(["c_paid", () => bot.api.sendMessage(chat, `${c.pay_tx ? "Prize paid to the winner" : "Prize refunded to the organizer"} from the escrow: <a href="${explorerTx(sig)}">transaction ↗</a>`, HTML)]);
    }
    for (const [kind, send] of jobs) {
      if (!await outboxClaim(c.id, kind)) continue;
      try {
        await send();
        sent++;
      } catch (e) {
        await outboxRelease(c.id, kind);
        logFailure(`notify.${kind}`, c.id, e);
      }
    }
  }
  return sent;
}
