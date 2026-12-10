/** Time zone helpers built on Intl (no dependencies). */

export const TZ_ALIASES: Record<string, string> = {
  WIB: "Asia/Jakarta",
  WITA: "Asia/Makassar",
  WIT: "Asia/Jayapura",
  UTC: "UTC",
  GMT: "UTC",
  SGT: "Asia/Singapore",
  MYT: "Asia/Kuala_Lumpur",
  ICT: "Asia/Bangkok",
  PHT: "Asia/Manila",
  HKT: "Asia/Hong_Kong",
  JST: "Asia/Tokyo",
  KST: "Asia/Seoul",
  IST: "Asia/Kolkata",
  CET: "Europe/Berlin",
  BST: "Europe/London",
  ET: "America/New_York",
  EST: "America/New_York",
  EDT: "America/New_York",
  PT: "America/Los_Angeles",
  PST: "America/Los_Angeles",
  PDT: "America/Los_Angeles",
};

export const TZ_LABEL: Record<string, string> = {
  "Asia/Jakarta": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Jayapura": "WIT",
  UTC: "UTC",
  "Asia/Singapore": "SGT",
};

export function normalizeTz(s: string | null | undefined): string | null {
  if (!s) return null;
  const up = s.trim().toUpperCase();
  if (TZ_ALIASES[up]) return TZ_ALIASES[up]!;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: s.trim() });
    return s.trim();
  } catch {
    return null;
  }
}

/** Offset (minutes) of `tz` at the given UTC instant. */
export function tzOffsetMin(tz: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((asUtc - utcMs) / 60000);
}

/** Wall-clock time in `tz` -> UTC milliseconds. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = tzOffsetMin(tz, guess);
  let utc = guess - off * 60000;
  const off2 = tzOffsetMin(tz, utc);
  if (off2 !== off) utc = guess - off2 * 60000;
  return utc;
}

/** "2026-12-12T20:00" (wall clock) in tz -> ISO UTC. */
export function localIsoToUtc(local: string, tz: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) throw new Error(`bad local time ${local}`);
  return new Date(zonedToUtc(+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, tz)).toISOString();
}

/** Calendar date in tz for an instant: { y, m, d, dow } (dow 0 = Sunday). */
export function localDate(utcMs: number, tz: string): { y: number; m: number; d: number; dow: number; h: number; mi: number } {
  const local = new Date(utcMs + tzOffsetMin(tz, utcMs) * 60000);
  return {
    y: local.getUTCFullYear(),
    m: local.getUTCMonth() + 1,
    d: local.getUTCDate(),
    dow: local.getUTCDay(),
    h: local.getUTCHours(),
    mi: local.getUTCMinutes(),
  };
}

export function fmtLocal(isoUtc: string, tz: string): string {
  const d = new Date(isoUtc);
  const s = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${s} ${TZ_LABEL[tz] ?? tz}`;
}

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function addDays(y: number, m: number, d: number, n: number): { y: number; m: number; d: number } {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}
