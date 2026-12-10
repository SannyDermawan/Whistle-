/**
 * Free points. Every member gets a weekly allowance of points to put on challenges.
 * Points have no cash value, can't be bought, sold or withdrawn.
 */
import { all, get, run, nowIso } from "../db";

export const WEEKLY_ALLOWANCE = 100;
export const POINT_CHOICES = [10, 25, 50];

export function isoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const wk = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, "0")}`;
}

/** Points the user has at play in challenges created this week (open, locked or deciding). */
export async function pointsInPlay(tgId: string, chatId: string): Promise<number> {
  const weekStart = startOfIsoWeek();
  const r = (await get<{ s: number }>(
    `SELECT COALESCE(SUM(points),0) AS s FROM challenges
       WHERE chat_id = ? AND created_at >= ? AND (challenger_id = ? OR opponent_id = ?)
       AND status IN ('OPEN','LOCKED','RESOLVING','DECIDED','DISPUTED','FINAL')`,
    chatId,
    weekStart,
    tgId,
    tgId,
  ))!;
  return r.s;
}

export async function allowanceLeft(tgId: string, chatId: string): Promise<number> {
  return Math.max(0, WEEKLY_ALLOWANCE - (await pointsInPlay(tgId, chatId)));
}

function startOfIsoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() - (day - 1));
  return t.toISOString();
}

/** Settle a final challenge. Idempotent (unique per user/challenge/reason). */
export async function settlePoints(
  chatId: string,
  challengeId: string,
  outcome: "WIN_A" | "WIN_B" | "NO_CONTEST",
  challenger: string,
  opponent: string,
  points: number,
): Promise<void> {
  const week = isoWeek();
  const ins = (tg: string, wk: string, delta: number, reason: string) =>
    run(
      "INSERT OR IGNORE INTO points_ledger (tg_id, chat_id, week, delta, reason, challenge_id, created_at) VALUES (?,?,?,?,?,?,?)",
      tg,
      chatId,
      wk,
      delta,
      reason,
      challengeId,
      nowIso(),
    );
  if (outcome === "NO_CONTEST") {
    await ins(challenger, week, 0, "no_contest");
    await ins(opponent, week, 0, "no_contest");
    return;
  }
  const [winner, loser] = outcome === "WIN_A" ? [challenger, opponent] : [opponent, challenger];
  await ins(winner, week, points, "win");
  await ins(loser, week, -points, "loss");
}

export interface BoardRow {
  tg_id: string;
  username: string | null;
  points: number;
  wins: number;
  losses: number;
  no_contests: number;
  accuracy: number | null;
  streak: number;
}

export async function leaderboard(chatId: string, limit = 20): Promise<BoardRow[]> {
  const rows = await all<Omit<BoardRow, "accuracy" | "streak">>(
    `SELECT l.tg_id, u.username,
        SUM(l.delta) AS points,
        SUM(CASE WHEN l.reason='win' THEN 1 ELSE 0 END) AS wins,
        SUM(CASE WHEN l.reason='loss' THEN 1 ELSE 0 END) AS losses,
        SUM(CASE WHEN l.reason='no_contest' THEN 1 ELSE 0 END) AS no_contests
       FROM points_ledger l LEFT JOIN users u ON u.tg_id = l.tg_id
       WHERE l.chat_id = ? GROUP BY l.tg_id ORDER BY points DESC, wins DESC LIMIT ?`,
    chatId,
    limit,
  );
  const out: BoardRow[] = [];
  for (const r of rows) {
    const hist = await all<{ reason: string }>(
      "SELECT reason FROM points_ledger WHERE chat_id = ? AND tg_id = ? AND reason IN ('win','loss') ORDER BY id DESC",
      chatId,
      r.tg_id,
    );
    let streak = 0;
    for (const h of hist) {
      if (h.reason === "win") streak++;
      else break;
    }
    const decided = r.wins + r.losses;
    out.push({ ...r, accuracy: decided ? r.wins / decided : null, streak });
  }
  return out;
}
