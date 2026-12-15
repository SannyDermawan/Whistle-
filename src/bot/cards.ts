/** Telegram message cards (HTML parse mode). Short, scannable, same layout every time. */
import { getRules } from "../core/rules";
import { claimText, type Terms } from "../core/terms";
import { fmtUsd, tidyNumbers } from "../core/explain";
import { fmtLocal } from "../agent/time";
import type { ChallengeRow, StoredFinal, StoredVerdict } from "../agent/store";
import { explorerTx } from "../solana/client";

export type Lang = "en" | "id";

const T = {
  rules: { en: "Rules card", id: "Kartu aturan" },
  claim: { en: "Claim", id: "Klaim" },
  deadline: { en: "Deadline", id: "Deadline" },
  token: { en: "Token", id: "Token" },
  settled: { en: "Settled by", id: "Diputus dengan" },
  points: { en: "Points", id: "Poin" },
  each: { en: "each side · free weekly points, no cash value", id: "per sisi · poin gratis mingguan, tanpa nilai uang" },
  take: { en: "Take the other side", id: "Ambil sisi lawan" },
  cancel: { en: "Cancel", id: "Batal" },
  waiting: { en: "Waiting for someone to take the other side.", id: "Menunggu ada yang mengambil sisi lawan." },
  locked: { en: "Locked", id: "Terkunci" },
  rulesHash: { en: "Rules hash", id: "Hash aturan" },
  onchain: { en: "on Solana", id: "di Solana" },
  pendingChain: { en: "onchain commit pending", id: "pencatatan onchain menunggu" },
  pools: { en: "Pools", id: "Pool" },
  verdict: { en: "Verdict", id: "Putusan" },
  dispute: { en: "Dispute", id: "Sanggah" },
  disputeHint: { en: "The losing side can dispute within", id: "Pihak yang kalah bisa menyanggah dalam" },
  minutes: { en: "minutes", id: "menit" },
  proof: { en: "Proof page", id: "Halaman bukti" },
  final: { en: "Final", id: "Final" },
  attribution: { en: "Data by CoinGecko API (GeckoTerminal onchain pools)", id: "Data oleh CoinGecko API (pool onchain GeckoTerminal)" },
} as const;

export function t(key: keyof typeof T, lang: Lang): string {
  return T[key][lang];
}

export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function who(u: { username: string | null; tg_id: string } | null | undefined, fallback: string): string {
  if (!u) return fallback;
  return u.username ? "@" + esc(u.username) : fallback;
}

export function settleLine(terms: Terms, lang: Lang): string {
  const r = getRules(terms.rule_version);
  if (lang === "id") {
    return `median close 1 menit selama ${r.window_min} menit sebelum deadline, dari maks ${r.max_pools} pool Solana (aturan ${terms.rule_version}). No contest jika pool berselisih >${r.max_pool_spread_pct}%, ada lonjakan >${r.spike_ratio}x, atau <${r.min_valid_pools} pool valid.`;
  }
  return `median of 1-minute closes over the ${r.window_min} minutes before the deadline, across up to ${r.max_pools} Solana pools (rule ${terms.rule_version}). No contest if pools disagree by >${r.max_pool_spread_pct}%, a >${r.spike_ratio}x spike, or <${r.min_valid_pools} valid pools.`;
}

function settleLineFor(terms: Terms, lang: Lang): string {
  if (terms.kind === "touch_above" || terms.kind === "touch_below") {
    const r = getRules(terms.rule_version);
    return lang === "id"
      ? `setiap menit sejak dikunci sampai deadline, median close dari ≥${r.min_valid_pools} pool yang selisihnya ≤${r.max_pool_spread_pct}% (aturan ${terms.rule_version}).`
      : `every minute from lock to deadline, median close of ≥${r.min_valid_pools} pools agreeing within ${r.max_pool_spread_pct}% (rule ${terms.rule_version}).`;
  }
  return settleLine(terms, lang);
}

export function proofUrl(id: string): string {
  return `${(process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/c/${id}`;
}

export function isPublicUrl(): boolean {
  return /^https:\/\//.test(process.env.PUBLIC_BASE_URL || "");
}

export function rulesCard(row: ChallengeRow, terms: Terms, lang: Lang): string {
  const lines = [
    `<b>WHISTLE · ${t("rules", lang)}</b>  <code>#${row.id.slice(-6)}</code>`,
    "",
    `<b>${t("claim", lang)} (${who(terms.challenger_tg, "A")}):</b> ${esc(claimText(terms))}`,
    `<b>${t("deadline", lang)}:</b> ${fmtLocal(terms.deadline_utc, terms.tz_display)} · ${terms.deadline_utc.slice(11, 16)} UTC`,
    `<b>${t("token", lang)}:</b> ${esc(terms.token.name)} · <code>${terms.token.mint.slice(0, 4)}…${terms.token.mint.slice(-4)}</code>${terms.other_token ? ` vs ${esc(terms.other_token.name)} · <code>${terms.other_token.mint.slice(0, 4)}…${terms.other_token.mint.slice(-4)}</code>` : ""}`,
    `<b>${t("settled", lang)}:</b> ${esc(settleLineFor(terms, lang))}`,
    `<b>${t("points", lang)}:</b> ${row.points} ${t("each", lang)}`,
  ];
  if (row.status === "OPEN") lines.push("", `<i>${t("waiting", lang)}</i>`);
  if (row.status !== "OPEN" && row.status !== "CLARIFY" && row.terms_hash) {
    lines.push("");
    lines.push(
      `<b>${t("locked", lang)}</b> · ${who(terms.challenger_tg, "A")} vs ${who(terms.opponent_tg, "B")} · ${t("rulesHash", lang)} <code>${row.terms_hash.slice(0, 12)}…</code>`,
    );
    lines.push(row.lock_tx ? `<a href="${explorerTx(row.lock_tx)}">${t("onchain", lang)} ↗</a>` : `<i>${t("pendingChain", lang)}</i>`);
    if (terms.pools.length) lines.push(`${t("pools", lang)}: ${terms.pools.map((p) => esc(`${p.name} (${p.dex})`)).join(", ")}`);
  }
  if (!isPublicUrl()) lines.push(`${t("proof", lang)}: ${proofUrl(row.id)}`);
  return lines.join("\n");
}

export function verdictCard(row: ChallengeRow, terms: Terms, sv: StoredVerdict, lang: Lang): string {
  const v = sv.verdict;
  const r = getRules(terms.rule_version);
  const head =
    v.outcome === "NO_CONTEST"
      ? lang === "id" ? "No contest" : "No contest"
      : `${v.outcome === "WIN_A" ? who(terms.challenger_tg, "Side A") : who(terms.opponent_tg, "Side B")} ${lang === "id" ? "menang" : "wins"}`;
  const body = sv.explanation_source === "llm" && sv.llm_text ? sv.llm_text : sv.text;
  const lines = [
    `<b>WHISTLE · ${t("verdict", lang)}</b>  <code>#${row.id.slice(-6)}</code>`,
    `<b>${esc(head)}</b>`,
    "",
    esc(tidyNumbers(body)),
  ];
  if (v.end?.p !== undefined) {
    const pools = v.end.pools.filter((p) => p.valid).map((p) => `${esc(p.name)}: ${fmtUsd(p.p_pool!)}`);
    if (pools.length) lines.push("", ...pools.map((p) => `· ${p}`));
  }
  lines.push("");
  if (row.decide_tx) lines.push(`<a href="${explorerTx(row.decide_tx)}">${lang === "id" ? "Hash putusan di Solana" : "Verdict hash on Solana"} ↗</a>`);
  if (v.outcome !== "NO_CONTEST") lines.push(`<i>${t("disputeHint", lang)} ${r.dispute_window_min} ${t("minutes", lang)}.</i>`);
  if (!isPublicUrl()) lines.push(`${t("proof", lang)}: ${proofUrl(row.id)}`);
  lines.push(`<i>${t("attribution", lang)}</i>`);
  return lines.join("\n");
}

export function finalCard(row: ChallengeRow, terms: Terms, f: StoredFinal, lang: Lang): string {
  const head =
    f.outcome === "NO_CONTEST"
      ? "No contest"
      : `${f.outcome === "WIN_A" ? who(terms.challenger_tg, "Side A") : who(terms.opponent_tg, "Side B")} ${lang === "id" ? "menang" : "wins"} · +${row.points} ${lang === "id" ? "poin" : "points"}`;
  const lines = [`<b>WHISTLE · ${t("final", lang)}</b>  <code>#${row.id.slice(-6)}</code>`, `<b>${esc(head)}</b>`, "", esc(tidyNumbers(f.text))];
  if (row.final_tx) lines.push(`<a href="${explorerTx(row.final_tx)}">${lang === "id" ? "Putusan final di Solana" : "Final verdict on Solana"} ↗</a>`);
  if (!isPublicUrl()) lines.push(`${t("proof", lang)}: ${proofUrl(row.id)}`);
  return lines.join("\n");
}

export const HELP = {
  en: `<b>Whistle</b> referees crypto price challenges in this group with CoinGecko data and locks the rules on Solana.

<b>Start one</b>
<code>/whistle BONK above 0.00003 Friday 20:00 WIB</code>
<code>/whistle SOL below 55 by tomorrow 21:00 UTC</code>
<code>/whistle JUP up 10% by Sunday 20:00 WIB</code>
<code>/whistle WIF outperforms BONK by Dec 14 18:00 SGT</code>

Whistle asks about anything unclear (which token, time zone, at the deadline or any time before), then someone takes the other side. At the deadline it settles from Solana pool data and posts a verdict with a proof page. The loser can dispute once.

<b>Other commands</b>
/board  group leaderboard
/tz WIB  set this group's time zone
/link  link a Solana wallet
/help  this message

Free points only. No money changes hands.`,
  id: `<b>Whistle</b> jadi wasit tantangan harga crypto di grup ini, pakai data CoinGecko, dan mengunci aturannya di Solana.

<b>Mulai</b>
<code>/whistle BONK di atas 0,00003 Jumat jam 20:00 WIB</code>
<code>/whistle SOL di bawah 55 sebelum besok 21:00 WIB</code>
<code>/whistle JUP naik 10% sampai Minggu 20:00 WIB</code>

Whistle menanyakan yang belum jelas (token mana, zona waktu, tepat saat deadline atau kapan saja), lalu ada yang mengambil sisi lawan. Saat deadline, Whistle memutus dari data pool Solana dan mengirim putusan dengan halaman bukti. Pihak yang kalah bisa menyanggah sekali.

/board klasemen · /tz WIB zona waktu grup · /link tautkan dompet · /help bantuan

Hanya poin gratis. Tidak ada uang.`,
};
