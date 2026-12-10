/**
 * Telegram front end (grammY). Thin: every decision goes through src/agent/service.
 * Callback data: w:<action>:<id>[:<arg>]  (a=accept, p=points, q=answer, x=cancel, d=dispute)
 */
import { randomBytes } from "node:crypto";
import { Bot, InlineKeyboard, type Context } from "grammy";
import { logFailure, nowIso, all, run } from "../db";
import * as svc from "../agent/service";
import { getChallenge, terms as rowTerms, upsertGroup, upsertUser, setGroupTz, outboxClaim, outboxRelease, updateChallenge, type ChallengeRow, type StoredVerdict, type StoredFinal } from "../agent/store";
import { leaderboard, allowanceLeft, POINT_CHOICES } from "../agent/points";
import { normalizeTz, TZ_LABEL } from "../agent/time";
import { rulesCard, verdictCard, finalCard, HELP, esc, isPublicUrl, proofUrl, type Lang } from "./cards";
import { registerContests } from "./contests";

type Party = svc.Party;

function party(ctx: Context): Party | null {
  const u = ctx.from;
  if (!u || u.is_bot) return null;
  return { tg_id: String(u.id), username: u.username ?? null };
}

function langOf(row: ChallengeRow | undefined): Lang {
  try {
    return (JSON.parse(row?.draft_json ?? "{}") as { lang?: Lang }).lang === "id" ? "id" : "en";
  } catch {
    return "en";
  }
}

function base(): string {
  return (process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
}

function proofButton(kb: InlineKeyboard, id: string, lang: Lang): InlineKeyboard {
  if (isPublicUrl()) kb.url(lang === "id" ? "Halaman bukti ↗" : "Proof page ↗", proofUrl(id));
  return kb;
}

function openKeyboard(row: ChallengeRow, lang: Lang): InlineKeyboard {
  const kb = new InlineKeyboard();
  for (const p of POINT_CHOICES) kb.text(`${row.points === p ? "● " : ""}${p} pts`, `w:p:${row.id}:${p}`);
  kb.row().text(lang === "id" ? "Ambil sisi lawan" : "Take the other side", `w:a:${row.id}`);
  kb.row().text(lang === "id" ? "Batal" : "Cancel", `w:x:${row.id}`);
  return kb;
}

function questionKeyboard(id: string, options: Array<{ label: string }>, lang: Lang): InlineKeyboard {
  const kb = new InlineKeyboard();
  options.forEach((o, i) => kb.text(o.label.slice(0, 60), `w:q:${id}:${i}`).row());
  kb.text(lang === "id" ? "Batal" : "Cancel", `w:x:${id}`);
  return kb;
}

const HTML = { parse_mode: "HTML" as const, link_preview_options: { is_disabled: true } };

async function presentOutcome(ctx: Context, out: svc.DraftOutcome | { kind: "ignored"; reason: string }, edit: boolean): Promise<void> {
  if (out.kind === "ignored") {
    if (ctx.callbackQuery) await ctx.answerCallbackQuery({ text: out.reason });
    return;
  }
  const row = await getChallenge(out.id);
  const lang = langOf(row);
  let text: string;
  let kb: InlineKeyboard | undefined;
  if (out.kind === "rejected") {
    text = `<b>WHISTLE</b>\n${esc(out.reason)}`;
  } else if (out.kind === "question") {
    text = `<b>WHISTLE</b> · ${lang === "id" ? "perlu kejelasan" : "needs one detail"}\n<i>“${esc(row!.source_text.slice(0, 160))}”</i>\n\n<b>${esc(out.text)}</b>`;
    kb = questionKeyboard(out.id, out.options, lang);
  } else {
    const t = rowTerms(row!)!;
    text = rulesCard(row!, t, lang);
    kb = proofButton(openKeyboard(row!, lang), out.id, lang);
  }
  if (edit && ctx.callbackQuery?.message) {
    await ctx.editMessageText(text, { ...HTML, reply_markup: kb });
    await ctx.answerCallbackQuery();
  } else {
    const m = await ctx.reply(text, { ...HTML, reply_markup: kb, reply_parameters: ctx.message ? { message_id: ctx.message.message_id, allow_sending_without_reply: true } : undefined });
    if (out.kind !== "rejected") await updateChallenge(out.id, { message_id: m.message_id });
  }
}

async function refreshCard(ctx: Context, id: string): Promise<void> {
  const row = await getChallenge(id);
  if (!row) return;
  const t = rowTerms(row);
  const lang = langOf(row);
  if (!t) return;
  const kb = row.status === "OPEN" ? proofButton(openKeyboard(row, lang), id, lang) : proofButton(new InlineKeyboard(), id, lang);
  let text = rulesCard(row, t, lang);
  if (row.status === "CANCELLED") text = `<s>${text}</s>\n\n<b>${lang === "id" ? "Dibatalkan." : "Cancelled."}</b>`;
  try {
    await ctx.editMessageText(text, { ...HTML, reply_markup: kb });
  } catch (e) {
    if (!String(e).includes("message is not modified")) throw e;
  }
}

export function createBot(token: string): Bot {
  const bot = new Bot(token);
  let botUsername = (process.env.TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");

  bot.use(async (ctx, next) => {
    const p = party(ctx);
    if (p) await upsertUser(p.tg_id, p.username);
    if (ctx.chat && ctx.chat.type !== "private") await upsertGroup(String(ctx.chat.id), "title" in ctx.chat ? ctx.chat.title ?? null : null);
    await next();
  });

  bot.command(["start", "help"], async (ctx) => {
    const lang: Lang = /^id/.test(ctx.from?.language_code ?? "") ? "id" : "en";
    await ctx.reply(HELP[lang], HTML);
  });

  const startChallenge = async (ctx: Context, text: string) => {
    const p = party(ctx);
    if (!p || !ctx.chat) return;
    if (!text.trim()) {
      await ctx.reply("Tell me the claim, e.g. <code>/whistle BONK above 0.00003 Friday 20:00 WIB</code>", HTML);
      return;
    }
    await ctx.replyWithChatAction("typing");
    const out = await svc.createChallenge(String(ctx.chat.id), p, text);
    await presentOutcome(ctx, out, false);
  };

  bot.command(["whistle", "w", "challenge"], (ctx) => startChallenge(ctx, ctx.match));
  registerContests(bot);

  bot.command("tz", async (ctx) => {
    if (!ctx.chat) return;
    const tz = normalizeTz(ctx.match);
    if (!tz) {
      await ctx.reply("Usage: <code>/tz WIB</code> (WIB, WITA, WIT, UTC, SGT, or an IANA name like Asia/Jakarta)", HTML);
      return;
    }
    await setGroupTz(String(ctx.chat.id), tz);
    await ctx.reply(`Time zone for this group: <b>${esc(TZ_LABEL[tz] ?? tz)}</b>`, HTML);
  });

  bot.command(["board", "leaderboard"], async (ctx) => {
    if (!ctx.chat) return;
    const rows = await leaderboard(String(ctx.chat.id), 10);
    const lines = rows.length
      ? rows.map(
          (r, i) =>
            `${String(i + 1).padStart(2, " ")}. ${r.username ? "@" + esc(r.username) : "anon"} · <b>${r.points}</b> pts · ${r.wins}W ${r.losses}L${r.no_contests ? ` ${r.no_contests}NC` : ""}${r.streak > 1 ? ` · ${r.streak} streak` : ""}`,
        )
      : ["No settled challenges yet. Start one with /whistle."];
    const p = party(ctx);
    const left = p ? await allowanceLeft(p.tg_id, String(ctx.chat.id)) : null;
    const kb = isPublicUrl() ? new InlineKeyboard().url("Full board ↗", `${base()}/g/${ctx.chat.id}`) : undefined;
    await ctx.reply(`<b>WHISTLE · Leaderboard</b>\n\n${lines.join("\n")}${left !== null ? `\n\n<i>Your free points left this week: ${left}</i>` : ""}`, { ...HTML, reply_markup: kb });
  });

  bot.command("link", async (ctx) => {
    const p = party(ctx);
    if (!p) return;
    const nonce = randomBytes(12).toString("hex");
    (await run("INSERT INTO wallet_nonces (nonce, tg_id, expires_at) VALUES (?,?,?)", nonce, p.tg_id, Date.now() + 15 * 60000));
    const url = `${base()}/link?n=${nonce}`;
    const text = `Link a Solana wallet by signing a message (no transaction, no fee). Link valid 15 minutes.\n${isPublicUrl() ? "" : url}`;
    if (ctx.chat?.type !== "private") {
      try {
        await ctx.api.sendMessage(Number(p.tg_id), text, isPublicUrl() ? { reply_markup: new InlineKeyboard().url("Sign with wallet ↗", url) } : {});
        await ctx.reply("Sent you a private message with the link.");
      } catch {
        await ctx.reply("Open a private chat with me first (press Start), then send /link there.");
      }
    } else {
      await ctx.reply(text, isPublicUrl() ? { reply_markup: new InlineKeyboard().url("Sign with wallet ↗", url) } : {});
    }
  });

  // Mentions: "@whistlebot SOL above 200 tomorrow 9pm WIB"
  bot.on("message:text", async (ctx, next) => {
    const txt = ctx.message.text;
    if (botUsername && txt.toLowerCase().includes("@" + botUsername.toLowerCase()) && !txt.startsWith("/")) {
      return startChallenge(ctx, txt.replace(new RegExp("@" + botUsername, "ig"), "").trim());
    }
    return next();
  });

  bot.callbackQuery(/^w:([apqxd]):([0-9a-z]+)(?::(\d+))?$/, async (ctx) => {
    const p = party(ctx);
    if (!p) return;
    const [, action, id, arg] = ctx.match;
    const row = await getChallenge(id!);
    const lang = langOf(row);
    try {
      switch (action) {
        case "q": {
          const out = await svc.answerByIndex(id!, p, Number(arg));
          await presentOutcome(ctx, out, true);
          return;
        }
        case "p": {
          const r = await svc.setPoints(id!, p, Number(arg));
          if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.reason }));
          await refreshCard(ctx, id!);
          return void (await ctx.answerCallbackQuery({ text: `${arg} points each side` }));
        }
        case "x": {
          const r = await svc.cancel(id!, p);
          if (!r.ok) return void (await ctx.answerCallbackQuery({ text: r.reason }));
          if (row?.terms_json) await refreshCard(ctx, id!);
          else await ctx.editMessageText(lang === "id" ? "Dibatalkan." : "Cancelled.");
          return void (await ctx.answerCallbackQuery());
        }
        case "a": {
          await ctx.answerCallbackQuery({ text: lang === "id" ? "Mengunci aturan…" : "Locking the rules…" });
          const r = await svc.accept(id!, p);
          if (!r.ok) {
            await ctx.reply(esc(r.reason ?? "Could not lock."), HTML);
            await refreshCard(ctx, id!);
            return;
          }
          await refreshCard(ctx, id!);
          return;
        }
        case "d": {
          await ctx.answerCallbackQuery({ text: lang === "id" ? "Memeriksa jalur data kedua…" : "Checking a second data path…" });
          const r = await svc.dispute(id!, p);
          if (!r.ok) await ctx.reply(esc(r.reason ?? "Dispute not accepted."), HTML);
          else {
            try {
              await ctx.editMessageReplyMarkup({ reply_markup: proofButton(new InlineKeyboard(), id!, lang) });
            } catch {
              /* message may be gone */
            }
          }
          return;
        }
      }
    } catch (e) {
      logFailure("bot.callback", id ?? null, e);
      try {
        await ctx.answerCallbackQuery({ text: "Something went wrong. Try again." });
      } catch {
        /* already answered */
      }
    }
  });

  bot.catch((err) => logFailure("bot", null, err.error));

  void bot.api.getMe().then((me) => (botUsername = me.username ?? "")).catch((e) => logFailure("bot.getMe", null, e));
  return bot;
}

/**
 * Restart-safe notifier: scans state (not in-memory events) and posts each message once,
 * claimed in the outbox table before sending and released if sending fails.
 */
export async function notify(bot: Bot): Promise<number> {
  const since = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
  const rows = (await all("SELECT * FROM challenges WHERE status IN ('DECIDED','DISPUTED','FINAL','EXPIRED') AND updated_at > ? ORDER BY updated_at", since)) as unknown as ChallengeRow[];
  let sent = 0;
  for (const row of rows) {
    const t = rowTerms(row);
    const lang = langOf(row);
    const chatId = Number(row.chat_id);
    if (!t || !Number.isFinite(chatId)) continue;
    const reply = row.message_id ? { reply_parameters: { message_id: row.message_id, allow_sending_without_reply: true } } : {};
    const jobs: Array<[string, () => Promise<unknown>]> = [];
    if (row.status === "EXPIRED") {
      jobs.push(["expired", () => bot.api.sendMessage(chatId, lang === "id" ? "Tidak ada yang mengambil sisi lawan sebelum deadline. Tantangan kedaluwarsa, tidak ada poin dipakai." : "Nobody took the other side before the deadline. Expired, no points used.", reply)]);
    }
    if (row.verdict_json) {
      const sv = JSON.parse(row.verdict_json) as StoredVerdict;
      const kb = new InlineKeyboard();
      if (sv.verdict.outcome !== "NO_CONTEST" && row.status === "DECIDED") kb.text(lang === "id" ? "Sanggah" : "Dispute", `w:d:${row.id}`);
      proofButton(kb, row.id, lang);
      jobs.push(["verdict", () => bot.api.sendMessage(chatId, verdictCard(row, t, sv, lang), { ...HTML, ...reply, reply_markup: kb })]);
    }
    if (row.status === "FINAL" && row.final_json) {
      const f = JSON.parse(row.final_json) as StoredFinal;
      jobs.push(["final", () => bot.api.sendMessage(chatId, finalCard(row, t, f, lang), { ...HTML, ...reply, reply_markup: proofButton(new InlineKeyboard(), row.id, lang) })]);
    }
    for (const [kind, send] of jobs) {
      if (!await outboxClaim(row.id, kind)) continue;
      try {
        await send();
        sent++;
      } catch (e) {
        await outboxRelease(row.id, kind);
        logFailure(`notify.${kind}`, row.id, e);
      }
    }
  }
  return sent;
}

export { nowIso };
