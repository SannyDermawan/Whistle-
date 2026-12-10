/**
 * Free points. Every member gets a weekly allowance of points to put on challenges.
 * Points have no cash value, can't be bought, sold or withdrawn.
 */
import { db, nowIso } from "../db";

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
export function pointsInPlay(tgId: string, chatId: string): number {
  const weekStart = startOfIsoWeek();
  const r = db()
    .prepare(
      `SELECT COALESCE(SUM(points),0) AS s FROM challenges
       WHERE chat_id = ? AND created_at >= ? AND (challenger_id = ? OR opponent_id = ?)
       AND status IN ('OPEN','LOCKED','RESOLVING','DECIDED','DISPUTED','FINAL')`,
    )
    .get(chatId, weekStart, tgId, tgId) as { s: number };
  return r.s;
}

export function allowanceLeft(tgId: string, chatId: string): number {
  return Math.max(0, WEEKLY_ALLOWANCE - pointsInPlay(tgId, chatId));
}

function startOfIsoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() - (day - 1));
  return t.toISOString();
}

/** Settle a final challenge. Idempotent (unique per user/challenge/reason). */
export function settlePoints(
  chatId: string,
  challengeId: string,
  outcome: "WIN_A" | "WIN_B" | "NO_CONTEST",
  challenger: string,
  opponent: string,
  points: number,
): void {
  const week = isoWeek();
  const ins = db().prepare(
    "INSERT OR IGNORE INTO points_ledger (tg_id, chat_id, week, delta, reason, challenge_id, created_at) VALUES (?,?,?,?,?,?,?)",
  );
  if (outcome === "NO_CONTEST") {
    ins.run(challenger, chatId, week, 0, "no_contest", challengeId, nowIso());
    ins.run(opponent, chatId, week, 0, "no_contest", challengeId, nowIso());
    return;
  }
  const [winner, loser] = outcome === "WIN_A" ? [challenger, opponent] : [opponent, challenger];
  ins.run(winner, chatId, week, points, "win", challengeId, nowIso());
  ins.run(loser, chatId, week, -points, "loss", challengeId, nowIso());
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

export function leaderboard(chatId: string, limit = 20): BoardRow[] {
  const rows = db()
    .prepare(
      `SELECT l.tg_id, u.username,
        SUM(l.delta) AS points,
        SUM(CASE WHEN l.reason='win' THEN 1 ELSE 0 END) AS wins,
        SUM(CASE WHEN l.reason='loss' THEN 1 ELSE 0 END) AS losses,
        SUM(CASE WHEN l.reason='no_contest' THEN 1 ELSE 0 END) AS no_contests
       FROM points_ledger l LEFT JOIN users u ON u.tg_id = l.tg_id
       WHERE l.chat_id = ? GROUP BY l.tg_id ORDER BY points DESC, wins DESC LIMIT ?`,
    )
    .all(chatId, limit) as Array<Omit<BoardRow, "accuracy" | "streak">>;
  return rows.map((r) => {
    const hist = db()
      .prepare("SELECT reason FROM points_ledger WHERE chat_id = ? AND tg_id = ? AND reason IN ('win','loss') ORDER BY id DESC")
      .all(chatId, r.tg_id) as Array<{ reason: string }>;
    let streak = 0;
    for (const h of hist) {
      if (h.reason === "win") streak++;
      else break;
    }
    const decided = r.wins + r.losses;
    return { ...r, accuracy: decided ? r.wins / decided : null, streak };
  });
}
