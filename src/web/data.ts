/** Read models for the web pages. Server-only. */
import { loadEnv } from "../env";
loadEnv();

import { db } from "../db";
import { getChallenge, getEvidence, terms as rowTerms, type ChallengeRow, type StoredFinal, type StoredVerdict } from "../agent/store";
import { getRules } from "../core/rules";
import type { Terms } from "../core/terms";
import { spentTodayUsd, spentTotalUsd } from "../agent/llm";
import { cluster, programId } from "../solana/client";

export interface ProofModel {
  row: ChallengeRow;
  terms: Terms | null;
  verdict: StoredVerdict | null;
  final: StoredFinal | null;
  evidence: ReturnType<typeof getEvidence>;
  chart: Array<{ pool: string; name: string; candles: Array<[number, number]> }>;
  disputeEndsAt: string | null;
  usernames: Record<string, string | null>;
  groupTitle: string | null;
}

export function getProof(id: string): ProofModel | null {
  const row = getChallenge(id);
  if (!row) return null;
  const t = rowTerms(row);
  const evidence = getEvidence(id);
  const chartStep = [...evidence].reverse().find((e) => e.title === "Chart data");
  const chart = ((chartStep?.numbers as { chart?: ProofModel["chart"] } | undefined)?.chart ?? []) as ProofModel["chart"];
  const verdict = row.verdict_json ? (JSON.parse(row.verdict_json) as StoredVerdict) : null;
  const final = row.final_json ? (JSON.parse(row.final_json) as StoredFinal) : null;
  const disputeEndsAt = row.decided_at && t ? new Date(Date.parse(row.decided_at) + getRules(t.rule_version).dispute_window_min * 60000).toISOString() : null;
  const ids = [row.challenger_id, row.opponent_id].filter(Boolean) as string[];
  const usernames: Record<string, string | null> = {};
  for (const u of ids) {
    const r = db().prepare("SELECT username FROM users WHERE tg_id = ?").get(u) as { username: string | null } | undefined;
    usernames[u] = r?.username ?? null;
  }
  const g = db().prepare("SELECT title FROM groups WHERE chat_id = ?").get(row.chat_id) as { title: string | null } | undefined;
  return { row, terms: t, verdict, final, evidence, chart, disputeEndsAt, usernames, groupTitle: g?.title ?? null };
}

export interface RecentItem {
  id: string;
  status: string;
  claim: string;
  token: string;
  deadline_utc: string | null;
  outcome: string | null;
}

export function recentChallenges(limit = 8, chatId?: string): RecentItem[] {
  const rows = (chatId
    ? db().prepare("SELECT * FROM challenges WHERE terms_json IS NOT NULL AND chat_id = ? ORDER BY updated_at DESC LIMIT ?").all(chatId, limit)
    : db().prepare("SELECT * FROM challenges WHERE terms_json IS NOT NULL AND status IN ('LOCKED','RESOLVING','DECIDED','DISPUTED','FINAL') ORDER BY updated_at DESC LIMIT ?").all(limit)) as unknown as ChallengeRow[];
  return rows.map((r) => {
    const t = rowTerms(r)!;
    const outcome = r.final_json ? (JSON.parse(r.final_json) as StoredFinal).outcome : r.verdict_json ? (JSON.parse(r.verdict_json) as StoredVerdict).verdict.outcome : null;
    return { id: r.id, status: r.status, claim: r.source_text, token: t.token.symbol, deadline_utc: r.deadline_utc, outcome };
  });
}

export interface StatusModel {
  counts: Record<string, number>;
  failures: Array<{ scope: string; ref: string | null; message: string; created_at: string }>;
  llmToday: number;
  llmTotal: number;
  llmInput: number;
  llmOutput: number;
  llmBudget: number;
  llmCalls: number;
  cgMode: string;
  cgCalls24h: number;
  heartbeat: string | null;
  cluster: string;
  programId: string;
  apiVerdicts: number;
  pendingChain: number;
}

export function getStatus(): StatusModel {
  const d = db();
  const counts = Object.fromEntries(
    (d.prepare("SELECT status, COUNT(*) AS n FROM challenges GROUP BY status").all() as Array<{ status: string; n: number }>).map((r) => [r.status, r.n]),
  );
  const failures = d.prepare("SELECT scope, ref, message, created_at FROM failures ORDER BY id DESC LIMIT 12").all() as StatusModel["failures"];
  const hb = d.prepare("SELECT at FROM heartbeat WHERE name = 'agent'").get() as { at: string } | undefined;
  const llmCalls = (d.prepare("SELECT COUNT(*) AS n FROM llm_usage").get() as { n: number }).n;
  const since = new Date(Date.now() - 86400000).toISOString();
  const cgCalls24h = (d.prepare("SELECT COUNT(*) AS n FROM evidence WHERE created_at > ? AND step_json LIKE '%\"kind\":\"fetch\"%'").get(since) as { n: number }).n;
  const apiVerdicts = (d.prepare("SELECT COUNT(*) AS n FROM api_calls").get() as { n: number }).n;
  const pendingChain = (
    d.prepare("SELECT COUNT(*) AS n FROM challenges WHERE (terms_hash IS NOT NULL AND lock_tx IS NULL AND status NOT IN ('CANCELLED')) OR (verdict_hash IS NOT NULL AND decide_tx IS NULL)").get() as { n: number }
  ).n;
  const key = process.env.COINGECKO_API_KEY ? (process.env.COINGECKO_PLAN === "demo" ? "demo" : "pro") : "public (keyless)";
  return {
    counts,
    failures,
    llmToday: spentTodayUsd(),
    llmTotal: spentTotalUsd().usd,
    llmInput: spentTotalUsd().input,
    llmOutput: spentTotalUsd().output,
    llmBudget: Number(process.env.LLM_DAILY_BUDGET_USD || 2),
    llmCalls,
    cgMode: key,
    cgCalls24h,
    heartbeat: hb?.at ?? null,
    cluster: cluster(),
    programId: programId().toBase58(),
    apiVerdicts,
    pendingChain,
  };
}

export function groupBoard(chatId: string) {
  const g = db().prepare("SELECT title, tz FROM groups WHERE chat_id = ?").get(chatId) as { title: string | null; tz: string | null } | undefined;
  return g ?? null;
}
