/**
 * Draft = what the user said, structured but not yet exact. Produced by the rule parser or by
 * the LLM (same schema). The clarifier below is deterministic code: it decides what is still
 * ambiguous and which question to ask. The LLM never decides that a draft is complete.
 */
import { z } from "zod";
import { addDays, localDate, normalizeTz, pad, zonedToUtc } from "./time";

export const DraftSchema = z.object({
  is_challenge: z.boolean().describe("true if the message states a checkable crypto price claim"),
  token: z.string().nullable().describe("token symbol or Solana mint exactly as written, without $"),
  other_token: z.string().nullable().describe("second token for 'outperform' claims"),
  kind: z.enum(["above", "below", "pct_change", "outperform"]).nullable(),
  mode: z
    .enum(["at", "anytime"])
    .nullable()
    .describe("for above/below: 'at' = at the deadline moment, 'anytime' = at any time before it; null if the user did not say"),
  threshold: z.string().nullable().describe("USD price as a plain decimal string, e.g. '0.00003'"),
  pct: z.string().nullable().describe("percent change as a decimal string, negative for down, e.g. '-10'"),
  date: z.string().nullable().describe("deadline date YYYY-MM-DD in the user's local calendar, if stated or resolvable"),
  time: z.string().nullable().describe("deadline time HH:mm 24h local, if stated"),
  relative_minutes: z.number().nullable().describe("deadline given as a duration from now ('in 3 hours'), in minutes"),
  date_vague: z.boolean().describe("true for vague dates like 'next week', 'soon', 'later'"),
  tz: z.string().nullable().describe("time zone as written (WIB, UTC, SGT, an IANA name) or null if not stated"),
  lang: z.enum(["en", "id"]),
});
export type Draft = z.infer<typeof DraftSchema>;

export function emptyDraft(lang: "en" | "id" = "en"): Draft {
  return {
    is_challenge: false,
    token: null,
    other_token: null,
    kind: null,
    mode: null,
    threshold: null,
    pct: null,
    date: null,
    time: null,
    relative_minutes: null,
    date_vague: false,
    tz: null,
    lang,
  };
}

// ---------------- rule parser ----------------

const DAYS_EN = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAYS_EN_SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAYS_ID = ["minggu", "senin", "selasa", "rabu", "kamis", "jumat", "sabtu"];
const MONTHS: Record<string, number> = {
  jan: 1, january: 1, januari: 1,
  feb: 2, february: 2, februari: 2,
  mar: 3, march: 3, maret: 3,
  apr: 4, april: 4,
  may: 5, mei: 5,
  jun: 6, june: 6, juni: 6,
  jul: 7, july: 7, juli: 7,
  aug: 8, august: 8, agu: 8, agustus: 8, agt: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10, okt: 10, oktober: 10,
  nov: 11, november: 11, nop: 11,
  dec: 12, december: 12, des: 12, desember: 12,
};
const STOP = new Set([
  "THE", "AT", "BY", "ON", "IN", "TO", "AND", "OR", "WILL", "BE", "IS", "ABOVE", "BELOW", "UNDER", "OVER", "UP", "DOWN",
  "PM", "AM", "UTC", "WIB", "WITA", "WIT", "GMT", "SGT", "HARI", "JAM", "DI", "ATAS", "BAWAH", "NAIK", "TURUN", "BESOK",
  "TEMBUS", "SEBELUM", "PADA", "I", "BET", "USD", "USDT", "USDC", "PRICE", "HARGA", "BEFORE", "TODAY", "TOMORROW", "NEXT",
  "WEEK", "MALAM", "PAGI", "SORE", "SIANG", "LAGI", "DALAM", "THAN", "MORE", "HIGHER", "LOWER", "BEATS", "VS", "X",
  "TONIGHT", "END", "OF", "MINGGU", "DEPAN", "DAN", "AKAN", "BAKAL", "INI", "ITU", "SAYA", "GUE", "GW", "AKU", "YANG",
  "LEBIH", "DARI", "KURANG", "HIT", "HITS", "TOUCH", "BREAK", "BREAKS", "REACH", "REACHES", "OUTPERFORM", "OUTPERFORMS",
  "ANYTIME", "WHISTLE", "CLOSE", "CLOSES", "FROM", "NOW", "HOURS", "HOUR", "DAYS", "DAY", "MINUTES", "SOON", "LATER",
  ...DAYS_EN.map((d) => d.toUpperCase()), ...DAYS_EN_SHORT.map((d) => d.toUpperCase()), ...DAYS_ID.map((d) => d.toUpperCase()),
  ...Object.keys(MONTHS).map((d) => d.toUpperCase()),
]);

/** Parse "0,00003", "$0.00003", "30k", "1.5m", "1,234.5". Returns a plain decimal string. */
export function parseNumber(raw: string): string | null {
  let s = raw.trim().replace(/^\$/, "").replace(/\$$/, "").toLowerCase();
  let mult = 1;
  if (/[0-9]k$/.test(s)) { mult = 1e3; s = s.slice(0, -1); }
  else if (/[0-9]m$/.test(s)) { mult = 1e6; s = s.slice(0, -1); }
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); // 1,234.5
  else if (/^\d+,\d+$/.test(s)) s = s.replace(",", "."); // Indonesian decimal comma 0,00003
  else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s) && !s.startsWith("0.")) s = s.replace(/\./g, "").replace(",", "."); // 1.234,5
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  if (mult === 1) return s;
  const n = Number(s) * mult;
  return Number.isFinite(n) ? String(n) : null;
}

const NUM = String.raw`\$?\d[\d.,]*(?:[km])?\b\$?`;

export function detectLang(text: string): "en" | "id" {
  return /\b(di atas|diatas|di bawah|dibawah|tembus|besok|hari|jam|naik|turun|sebelum|minggu depan|lebih dari|kurang dari|malam|sore|pagi|nanti|lagi|dalam)\b/i.test(text)
    ? "id"
    : "en";
}

/** Deterministic parser for common phrasings in English and Indonesian. */
export function ruleParse(text: string, nowMs: number, refTz: string): Draft {
  const t = " " + text.replace(/\s+/g, " ").trim() + " ";
  const low = t.toLowerCase();
  const d = emptyDraft(detectLang(text));

  // ---- tokens: $SYM, mints, or capitalised words that look like tickers ----
  const mints = [...t.matchAll(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/g)].map((m) => m[1]!);
  const dollarSyms = [...t.matchAll(/\$([A-Za-z][A-Za-z0-9]{1,14})\b/g)].map((m) => m[1]!.toUpperCase());
  const capsSyms = [...t.matchAll(/\b([A-Z][A-Z0-9]{1,14})\b/g)].map((m) => m[1]!).filter((s) => !STOP.has(s) && !/^\d/.test(s));
  const syms = [...new Set([...mints, ...dollarSyms, ...capsSyms])];

  // ---- kind ----
  const above = /\b(above|at least|minimal|minimum|over|higher than|more than|greater than|di ?atas|lebih dari|tembus|break(?:s)?|hit(?:s)?|reach(?:es)?|touch(?:es)?|pump(?:s)? to|flip(?:s)?)\b|>/i;
  const below = /\b(below|at most|maksimal|maximum|under|lower than|less than|di ?bawah|kurang dari|drop(?:s)? (?:to|below)|dump(?:s)? to|turun ke|jatuh ke|fall(?:s)? (?:to|below))\b|</i;
  const pctRe = new RegExp(String.raw`\b(up|down|naik|turun|pump(?:s)?|dump(?:s)?|gain(?:s)?|drop(?:s)?|\+|-)\s*(?:by\s*)?(\d+(?:[.,]\d+)?)\s*(?:%|persen|percent)`, "i");
  const pctRe2 = /([+-]?\d+(?:[.,]\d+)?)\s*(?:%|persen|percent)\s*(up|down|naik|turun)?/i;
  const outRe = /\b(outperform(?:s)?|beat(?:s)?|ngalahin|mengalahkan|lebih kuat dari|stronger than|better than)\b/i;

  const pm = pctRe.exec(t);
  if (outRe.test(t) && syms.length >= 2) {
    d.kind = "outperform";
  } else if (pm) {
    d.kind = "pct_change";
    const neg = /down|turun|dump|drop|-/i.test(pm[1]!);
    d.pct = (neg ? "-" : "") + pm[2]!.replace(",", ".");
  } else if (above.test(t)) d.kind = "above";
  else if (below.test(t)) d.kind = "below";
  else {
    const p2 = pctRe2.exec(t);
    if (p2) {
      d.kind = "pct_change";
      const v = p2[1]!.replace(",", ".");
      d.pct = /down|turun/i.test(p2[2] ?? "") && !v.startsWith("-") ? "-" + v : v.replace("+", "");
    }
  }

  // ---- threshold: first price-looking number after the comparator ----
  if (d.kind === "above" || d.kind === "below") {
    const re = d.kind === "above" ? above : below;
    const idx = t.search(re);
    const after = t.slice(Math.max(0, idx));
    const m = new RegExp(String.raw`(?:^|[\s>$<])(${NUM})`, "i").exec(after.replace(/^[<>]/, " "));
    if (m) {
      const raw = m[1]!;
      // skip things that are clearly times ("8pm", "20:00")
      const rest = after.slice(m.index + m[0].length, m.index + m[0].length + 4);
      if (!/^\s*(pm|am|:|\.\d\d\b)/i.test(rest)) d.threshold = parseNumber(raw);
    }
  }

  // ---- tokens assignment ----
  if (d.kind === "outperform") {
    d.token = syms[0] ?? null;
    d.other_token = syms[1] ?? null;
  } else d.token = syms[0] ?? null;
  // also accept lowercase known-ish word right before the comparator: "bonk above 0.00003"
  if (!d.token) {
    const m = /\b([a-z][a-z0-9]{1,14})\s+(?:will\s+be\s+|is\s+|bakal\s+|akan\s+)?(?:above|over|below|under|di ?atas|di ?bawah|tembus|up|down|naik|turun|hits?|breaks?)\b/i.exec(t);
    if (m && !STOP.has(m[1]!.toUpperCase())) d.token = m[1]!.toUpperCase();
  }

  // ---- mode ----
  // Only explicit wording sets the mode. "by Friday", "until", "on Friday" are genuinely ambiguous
  // (at the deadline, or at any point before?), so Whistle asks instead of guessing.
  if (/\b(before|sebelum|anytime|any time|kapan ?saja|kapanpun|at any point|at some point|sempat)\b/i.test(t)) d.mode = "anytime";
  if (/\b(at (?:the )?deadline|closes?|closing|tutup|tepat|pas deadline|saat deadline)\b/i.test(t) && d.mode !== "anytime") d.mode = "at";
  if (d.kind === "pct_change" || d.kind === "outperform") d.mode = "at";

  // ---- time zone ----
  const tzm = /\b(WIB|WITA|WIT|UTC|GMT|SGT|MYT|ICT|PHT|HKT|JST|KST|IST|CET|BST|ET|EST|EDT|PT|PST|PDT)\b/i.exec(t);
  if (tzm) d.tz = tzm[1]!.toUpperCase();

  // ---- vague dates ----
  if (/\b(next week|minggu depan|soon|later|nanti|bulan depan|next month|someday|kapan-kapan|akhir minggu|end of (the )?week|this week|minggu ini|eventually)\b/i.test(low)) {
    d.date_vague = true;
  }

  // ---- relative durations ----
  const rel = /\b(?:in|dalam)\s+(\d+)\s*(minutes?|mins?|menit|hours?|hrs?|jam|days?|hari)\b|\b(\d+)\s*(minutes?|mins?|menit|hours?|hrs?|jam|days?|hari)\s*(?:from now|lagi)\b/i.exec(t);
  if (rel) {
    const n = Number(rel[1] ?? rel[3]);
    const unit = (rel[2] ?? rel[4])!.toLowerCase();
    d.relative_minutes = /^(min|menit)/.test(unit) ? n : /^(hour|hr|jam)/.test(unit) ? n * 60 : n * 1440;
  }

  // ---- dates ----
  const tzForDates = normalizeTz(d.tz) ?? refTz;
  const today = localDate(nowMs, tzForDates);
  let date: { y: number; m: number; d: number } | null = null;
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(t);
  const dm = /\b(\d{1,2})\s+([A-Za-z]{3,9})\b/.exec(t);
  const md = /\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/.exec(t);
  if (iso) date = { y: +iso[1]!, m: +iso[2]!, d: +iso[3]! };
  else if (dm && MONTHS[dm[2]!.toLowerCase()]) date = { y: today.y, m: MONTHS[dm[2]!.toLowerCase()]!, d: +dm[1]! };
  else if (md && MONTHS[md[1]!.toLowerCase()]) date = { y: today.y, m: MONTHS[md[1]!.toLowerCase()]!, d: +md[2]! };
  if (date && (date.m < today.m || (date.m === today.m && date.d < today.d)) && !iso) date.y += 1;

  if (!date) {
    if (/\b(today|hari ini|tonight|malam ini|nanti malam)\b/i.test(t)) date = { y: today.y, m: today.m, d: today.d };
    else if (/\b(day after tomorrow|lusa)\b/i.test(t)) date = addDays(today.y, today.m, today.d, 2);
    else if (/\b(tomorrow|besok)\b/i.test(t)) date = addDays(today.y, today.m, today.d, 1);
    else if (/\b(yesterday|kemarin)\b/i.test(t)) date = addDays(today.y, today.m, today.d, -1);
    else {
      for (let i = 0; i < 7; i++) {
        const en = new RegExp(String.raw`\b(${DAYS_EN[i]}|${DAYS_EN_SHORT[i]})\b`, "i");
        const id = i === 0 ? /\bhari minggu\b/i : new RegExp(String.raw`\b(hari\s+)?${DAYS_ID[i]}\b|\bjum'at\b`, "i");
        const idOk = i === 5 ? /\bjum'?at\b/i.test(t) : id.test(t);
        if (en.test(t) || idOk) {
          let delta = (i - today.dow + 7) % 7;
          const nextWeek = /\b(next|depan)\b/i.test(t) && !d.date_vague;
          if (nextWeek && delta === 0) delta = 7;
          date = addDays(today.y, today.m, today.d, delta);
          break;
        }
      }
    }
  }
  if (date) d.date = `${date.y}-${pad(date.m)}-${pad(date.d)}`;

  // ---- times ----
  let hh: number | null = null;
  let mm = 0;
  const hm = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/.exec(t);
  const ampm = /\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i.exec(t);
  const jam = /\bjam\s+(\d{1,2})(?:[:.](\d{2}))?\s*(pagi|siang|sore|malam)?\b/i.exec(t);
  if (ampm) {
    hh = (+ampm[1]! % 12) + (ampm[3]!.toLowerCase() === "pm" ? 12 : 0);
    mm = ampm[2] ? +ampm[2] : 0;
  } else if (jam) {
    hh = +jam[1]!;
    mm = jam[2] ? +jam[2] : 0;
    const part = (jam[3] ?? "").toLowerCase();
    if ((part === "malam" || part === "sore") && hh < 12) hh += 12;
    if (part === "siang" && hh < 11) hh += 12;
  } else if (hm && !(d.threshold && d.threshold.includes(hm[0]!.replace(":", ".")))) {
    hh = +hm[1]!;
    mm = +hm[2]!;
  } else if (/\b(midnight|tengah malam)\b/i.test(t)) {
    hh = 23;
    mm = 59;
  } else if (/\b(noon)\b/i.test(t)) hh = 12;
  if (hh !== null) d.time = `${pad(hh)}:${pad(mm)}`;
  if (d.time && !d.date && d.relative_minutes === null && !d.date_vague) d.date = `${today.y}-${pad(today.m)}-${pad(today.d)}`;

  d.is_challenge = !!(d.token && d.kind);
  return d;
}

// ---------------- clarifier ----------------

export type QuestionKey = "token" | "tz" | "time" | "date" | "mode";

export interface ClarifyContext {
  nowMs: number;
  /** Group's saved time zone (from /tz), if any. */
  groupTz: string | null;
  /** Result of token lookup: "picked" means no question needed. */
  tokenAmbiguous: boolean;
  tokenFound: boolean;
  otherTokenAmbiguous?: boolean;
  otherTokenFound?: boolean;
  minLeadMin: number;
  maxDurationDays: number;
}

export interface ClarifyResult {
  missing: QuestionKey[];
  reject?: string;
}

export function evaluateDraft(d: Draft, ctx: ClarifyContext): ClarifyResult {
  const missing: QuestionKey[] = [];
  if (!d.is_challenge || !d.kind || !d.token) {
    return { missing, reject: "I couldn't find a token and a price claim. Try: /whistle BONK above 0.00003 Friday 20:00 WIB" };
  }
  if ((d.kind === "above" || d.kind === "below") && !d.threshold) {
    return { missing, reject: "What price? Example: /whistle SOL above 70 tomorrow 20:00 WIB" };
  }
  if (d.threshold && !(Number(d.threshold) > 0)) return { missing, reject: "The price must be above zero." };
  if (d.kind === "pct_change" && !d.pct) return { missing, reject: "What percentage? Example: /whistle JUP up 10% by Friday 20:00 WIB" };
  if (d.kind === "outperform" && !d.other_token) return { missing, reject: "Outperform which token? Example: /whistle WIF outperforms BONK by Sunday 21:00 WIB" };
  if (!ctx.tokenFound) return { missing, reject: `I couldn't find ${d.token} on Solana in CoinGecko's data.` };
  if (d.kind === "outperform" && ctx.otherTokenFound === false) return { missing, reject: `I couldn't find ${d.other_token} on Solana in CoinGecko's data.` };

  if (ctx.tokenAmbiguous || ctx.otherTokenAmbiguous) missing.push("token");
  if (d.relative_minutes === null) {
    if (d.date_vague || !d.date) missing.push("date");
    else if (!d.time) missing.push("time");
    if (!normalizeTz(d.tz) && !ctx.groupTz) missing.push("tz");
  }
  if ((d.kind === "above" || d.kind === "below") && !d.mode) missing.push("mode");
  if (missing.length > 3) return { missing, reject: "That's too open to referee fairly (more than 3 open questions). Please add the token, price, day, time and time zone." };
  return { missing };
}

/** Deadline in UTC ISO from a complete draft. */
export function draftDeadline(d: Draft, nowMs: number, groupTz: string | null): { iso: string; tz: string } | null {
  const tz = normalizeTz(d.tz) ?? groupTz ?? "UTC";
  if (d.relative_minutes !== null) {
    const ms = Math.ceil((nowMs + d.relative_minutes * 60000) / 60000) * 60000;
    return { iso: new Date(ms).toISOString(), tz };
  }
  if (!d.date || !d.time || d.date_vague) return null;
  const [y, m, day] = d.date.split("-").map(Number) as [number, number, number];
  const [hh, mi] = d.time.split(":").map(Number) as [number, number];
  return { iso: new Date(zonedToUtc(y, m, day, hh, mi, tz)).toISOString(), tz };
}

export function validateDeadline(iso: string, nowMs: number, minLeadMin: number, maxDays: number): string | null {
  const t = Date.parse(iso);
  if (t < nowMs + minLeadMin * 60000) return `The deadline must be at least ${minLeadMin} minutes from now.`;
  if (t > nowMs + maxDays * 86400000) return `The deadline can be at most ${maxDays} days away.`;
  return null;
}

/**
 * evaluateDraft plus an early deadline check: when the deadline is already exact (date, time and
 * zone known), reject a past or too-distant deadline before asking anything else.
 */
export function evaluateWithDeadline(d: Draft, ctx: ClarifyContext): ClarifyResult {
  const ev = evaluateDraft(d, ctx);
  if (ev.reject) return ev;
  const timeKnown = !ev.missing.some((k) => k === "date" || k === "time" || k === "tz");
  if (timeKnown) {
    const dl = draftDeadline(d, ctx.nowMs, ctx.groupTz);
    if (dl) {
      const bad = validateDeadline(dl.iso, ctx.nowMs, ctx.minLeadMin, ctx.maxDurationDays);
      if (bad) return { missing: [], reject: bad };
    }
  }
  return ev;
}
