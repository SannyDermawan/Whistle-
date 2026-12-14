/** Public links shared by server components. */
export function botLink(): string {
  const u = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "");
  return u ? `https://t.me/${u}?startgroup=true` : "https://t.me/";
}
