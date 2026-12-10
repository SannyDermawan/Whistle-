/** Typed access to challenge rows, evidence and the outbox. */
import { randomBytes } from "node:crypto";
import { db, nowIso } from "../db";
import type { Draft } from "./draft";
import type { Terms, TokenRef } from "../core/terms";
import type { TokenCandidate } from "../core/market";
import type { Verdict } from "../core/engine";
import type { DisputeResult } from "../core/dispute";

export type Status = "DRAFT" | "CLARIFY" | "OPEN" | "LOCKED" | "RESOLVING" | "DECIDED" | "DISPUTED" | "FINAL" | "CANCELLED" | "EXPIRED" | "REJECTED";

export interface ClarifyState {
  draft: Draft;
  token?: TokenRef;
  other_token?: TokenRef;
  token_options?: TokenCandidate[];
  other_token_options?: TokenCandidate[];
  asked: string[];
  pending?: string;
  pending_options?: Array<{ label: string; value: string }>;
  tz?: string;
}

export interface ChallengeRow {
  id: string;
  chat_id: string;
  status: Status;
  source_text: string;
  draft_json: string | null;
  clarify_json: string | null;
  terms_json: string | null;
  terms_hash: string | null;
  challenger_id: string;
  opponent_id: string | null;
  points: number;
  message_id: number | null;
  deadline_utc: string | null;
  locked_at: string | null;
  lock_tx: string | null;
  verdict_json: string | null;
  verdict_hash: string | null;
  decided_at: string | null;
  decide_tx: string | null;
  dispute_json: string | null;
  final_json: string | null;
  final_hash: string | null;
  final_at: string | null;
  final_tx: string | null;
  attempts: number;
  next_attempt_at: string | null;
  last_error: string | null;
  contest_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredVerdict {
  verdict: Verdict;
  text: string;
  llm_text?: string | null;
  llm_guard?: { ok: boolean; unknown: string[] } | null;
  explanation_source: "llm" | "template";
}

export interface StoredFinal {
  outcome: Verdict["outcome"];
  dispute?: DisputeResult;
  text: string;
}

export function newId(): string {
  // short, URL-safe, sortable-ish
  const t = Date.now().toString(36);
  return (t + randomBytes(5).toString("hex")).slice(0, 16);
}

export function getChallenge(id: string): ChallengeRow | undefined {
  return db().prepare("SELECT * FROM challenges WHERE id = ?").get(id) as ChallengeRow | undefined;
}

export function updateChallenge(id: string, fields: Partial<ChallengeRow>): void {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  db()
    .prepare(`UPDATE challenges SET ${sets}, updated_at = ? WHERE id = ?`)
    .run(...keys.map((k) => (fields as Record<string, unknown>)[k] as never), nowIso(), id);
}

/** Atomic status transition: only succeeds if the row is still in `from`. */
export function transition(id: string, from: Status[], to: Status, fields: Partial<ChallengeRow> = {}): boolean {
  const keys = Object.keys(fields);
  const sets = ["status = ?", ...keys.map((k) => `${k} = ?`), "updated_at = ?"].join(", ");
  const res = db()
    .prepare(`UPDATE challenges SET ${sets} WHERE id = ? AND status IN (${from.map(() => "?").join(",")})`)
    .run(to, ...keys.map((k) => (fields as Record<string, unknown>)[k] as never), nowIso(), id, ...from);
  return Number(res.changes) === 1;
}

export function terms(row: ChallengeRow): Terms | null {
  return row.terms_json ? (JSON.parse(row.terms_json) as Terms) : null;
}

export function clarify(row: ChallengeRow): ClarifyState | null {
  return row.clarify_json ? (JSON.parse(row.clarify_json) as ClarifyState) : null;
}

// ---------- evidence ----------

export interface EvidenceStep {
  t: string;
  kind: "fetch" | "compute" | "decision" | "chain" | "note";
  title: string;
  endpoint?: string;
  url?: string;
  params?: Record<string, unknown>;
  status?: number;
  sha256?: string;
  cached?: boolean;
  numbers?: Record<string, unknown>;
  detail?: string;
}

export function addEvidence(challengeId: string, phase: string, step: Omit<EvidenceStep, "t"> & { t?: string }): void {
  const d = db();
  const row = d.prepare("SELECT COALESCE(MAX(seq),0) AS m FROM evidence WHERE challenge_id = ?").get(challengeId) as { m: number };
  d.prepare("INSERT INTO evidence (challenge_id, seq, phase, step_json, created_at) VALUES (?,?,?,?,?)").run(
    challengeId,
    row.m + 1,
    phase,
    JSON.stringify({ t: step.t ?? nowIso(), ...step }),
    nowIso(),
  );
}

export function getEvidence(challengeId: string): Array<EvidenceStep & { seq: number; phase: string }> {
  const rows = db().prepare("SELECT seq, phase, step_json FROM evidence WHERE challenge_id = ? ORDER BY seq").all(challengeId) as Array<{
    seq: number;
    phase: string;
    step_json: string;
  }>;
  return rows.map((r) => ({ seq: r.seq, phase: r.phase, ...(JSON.parse(r.step_json) as EvidenceStep) }));
}

// ---------- users / groups ----------

export function upsertUser(tgId: string, username: string | null): void {
  db()
    .prepare("INSERT INTO users (tg_id, username, created_at) VALUES (?,?,?) ON CONFLICT(tg_id) DO UPDATE SET username = excluded.username")
    .run(tgId, username, nowIso());
}

export function getUser(tgId: string): { tg_id: string; username: string | null; wallet: string | null; lang: string | null } | undefined {
  return db().prepare("SELECT tg_id, username, wallet, lang FROM users WHERE tg_id = ?").get(tgId) as never;
}

export function upsertGroup(chatId: string, title: string | null): void {
  db()
    .prepare("INSERT INTO groups (chat_id, title, created_at) VALUES (?,?,?) ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title")
    .run(chatId, title, nowIso());
}

export function groupTz(chatId: string): string | null {
  const r = db().prepare("SELECT tz FROM groups WHERE chat_id = ?").get(chatId) as { tz: string | null } | undefined;
  return r?.tz ?? null;
}

export function setGroupTz(chatId: string, tz: string): void {
  db().prepare("UPDATE groups SET tz = ? WHERE chat_id = ?").run(tz, chatId);
}

// ---------- outbox (idempotent notifications) ----------

export function outboxClaim(challengeId: string, kind: string): boolean {
  db().exec("CREATE TABLE IF NOT EXISTS outbox (challenge_id TEXT NOT NULL, kind TEXT NOT NULL, sent_at TEXT, PRIMARY KEY (challenge_id, kind))");
  const r = db().prepare("INSERT OR IGNORE INTO outbox (challenge_id, kind, sent_at) VALUES (?,?,?)").run(challengeId, kind, nowIso());
  return Number(r.changes) === 1;
}

export function outboxRelease(challengeId: string, kind: string): void {
  db().prepare("DELETE FROM outbox WHERE challenge_id = ? AND kind = ?").run(challengeId, kind);
}
