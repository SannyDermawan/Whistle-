/** Typed access to challenge rows, evidence and the outbox. */
import { randomBytes } from "node:crypto";
import { all, get, run, nowIso, type Arg } from "../db";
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

export async function getChallenge(id: string): Promise<ChallengeRow | undefined> {
  return get<ChallengeRow>("SELECT * FROM challenges WHERE id = ?", id);
}

export async function updateChallenge(id: string, fields: Partial<ChallengeRow>): Promise<void> {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = ?`).join(", ");
  await run(`UPDATE challenges SET ${sets}, updated_at = ? WHERE id = ?`, ...keys.map((k) => (fields as Record<string, Arg>)[k]), nowIso(), id);
}

/** Atomic status transition: only succeeds if the row is still in `from`. */
export async function transition(id: string, from: Status[], to: Status, fields: Partial<ChallengeRow> = {}): Promise<boolean> {
  const keys = Object.keys(fields);
  const sets = ["status = ?", ...keys.map((k) => `${k} = ?`), "updated_at = ?"].join(", ");
  const res = await run(
    `UPDATE challenges SET ${sets} WHERE id = ? AND status IN (${from.map(() => "?").join(",")})`,
    to,
    ...keys.map((k) => (fields as Record<string, Arg>)[k]),
    nowIso(),
    id,
    ...from,
  );
  return res.changes === 1;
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

export async function addEvidence(challengeId: string, phase: string, step: Omit<EvidenceStep, "t"> & { t?: string }): Promise<void> {
  // seq is computed inside the INSERT so concurrent writers cannot pick the same number twice.
  await run(
    "INSERT INTO evidence (challenge_id, seq, phase, step_json, created_at) SELECT ?, COALESCE(MAX(seq),0)+1, ?, ?, ? FROM evidence WHERE challenge_id = ?",
    challengeId,
    phase,
    JSON.stringify({ t: step.t ?? nowIso(), ...step }),
    nowIso(),
    challengeId,
  );
}

export async function getEvidence(challengeId: string): Promise<Array<EvidenceStep & { seq: number; phase: string }>> {
  const rows = await all<{ seq: number; phase: string; step_json: string }>(
    "SELECT seq, phase, step_json FROM evidence WHERE challenge_id = ? ORDER BY seq",
    challengeId,
  );
  return rows.map((r) => ({ seq: r.seq, phase: r.phase, ...(JSON.parse(r.step_json) as EvidenceStep) }));
}

// ---------- users / groups ----------

export async function upsertUser(tgId: string, username: string | null): Promise<void> {
  await run("INSERT INTO users (tg_id, username, created_at) VALUES (?,?,?) ON CONFLICT(tg_id) DO UPDATE SET username = excluded.username", tgId, username, nowIso());
}

export async function getUser(tgId: string): Promise<{ tg_id: string; username: string | null; wallet: string | null; lang: string | null } | undefined> {
  return get("SELECT tg_id, username, wallet, lang FROM users WHERE tg_id = ?", tgId);
}

export async function upsertGroup(chatId: string, title: string | null): Promise<void> {
  await run("INSERT INTO groups (chat_id, title, created_at) VALUES (?,?,?) ON CONFLICT(chat_id) DO UPDATE SET title = excluded.title", chatId, title, nowIso());
}

export async function groupTz(chatId: string): Promise<string | null> {
  const r = await get<{ tz: string | null }>("SELECT tz FROM groups WHERE chat_id = ?", chatId);
  return r?.tz ?? null;
}

export async function setGroupTz(chatId: string, tz: string): Promise<void> {
  await run("UPDATE groups SET tz = ? WHERE chat_id = ?", tz, chatId);
}

// ---------- outbox (idempotent notifications) ----------

export async function outboxClaim(challengeId: string, kind: string): Promise<boolean> {
  const r = await run("INSERT OR IGNORE INTO outbox (challenge_id, kind, sent_at) VALUES (?,?,?)", challengeId, kind, nowIso());
  return r.changes === 1;
}

export async function outboxRelease(challengeId: string, kind: string): Promise<void> {
  await run("DELETE FROM outbox WHERE challenge_id = ? AND kind = ?", challengeId, kind);
}
