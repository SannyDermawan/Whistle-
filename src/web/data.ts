/** Read models for the web pages. Server-only. */
// Next.js loads .env itself; only the network defaults are needed here.
import "../net";

import { all, get } from "../db";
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
  evidence: Awaited<ReturnType<typeof getEvidence>>;
  chart: Array<{ pool: string; name: string; candles: Array<[number, number]> }>;
  disputeEndsAt: string | null;
  usernames: Record<string, string | null>;
  groupTitle: string | null;
}

export async function getProof(id: string): Promise<ProofModel | null> {
  const row = await getChallenge(id);
  if (!row) return null;
  const t = rowTerms(row);
  const evidence = await getEvidence(id);
  const chartStep = [...evidence].reverse().find((e) => e.title === "Chart data");
  const chart = ((chartStep?.numbers as { chart?: ProofModel["chart"] } | undefined)?.chart ?? []) as ProofModel["chart"];
  const verdict = row.verdict_json ? (JSON.parse(row.verdict_json) as StoredVerdict) : null;
  const final = row.final_json ? (JSON.parse(row.final_json) as StoredFinal) : null;
  const disputeEndsAt = row.decided_at && t ? new Date(Date.parse(row.decided_at) + getRules(t.rule_version).dispute_window_min * 60000).toISOString() : null;
  const ids = [row.challenger_id, row.opponent_id].filter(Boolean) as string[];
  const usernames: Record<string, string | null> = {};
  for (const u of ids) {
    const r = (await get("SELECT username FROM users WHERE tg_id = ?", u)) as { username: string | null } | undefined;
    usernames[u] = r?.username ?? null;
  }
  const g = (await get("SELECT title FROM groups WHERE chat_id = ?", row.chat_id)) as { title: string | null } | undefined;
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

export async function recentChallenges(limit = 8, chatId?: string): Promise<RecentItem[]> {
  const rows = (chatId
    ? (await all("SELECT * FROM challenges WHERE terms_json IS NOT NULL AND chat_id = ? ORDER BY updated_at DESC LIMIT ?", chatId, limit))
    : (await all("SELECT * FROM challenges WHERE terms_json IS NOT NULL AND status IN ('LOCKED','RESOLVING','DECIDED','DISPUTED','FINAL') ORDER BY updated_at DESC LIMIT ?", limit))) as unknown as ChallengeRow[];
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

export async function getStatus(): Promise<StatusModel> {
  const counts = Object.fromEntries(
    ((await all("SELECT status, COUNT(*) AS n FROM challenges GROUP BY status")) as Array<{ status: string; n: number }>).map((r) => [r.status, r.n]),
  );
  const failures = (await all("SELECT scope, ref, message, created_at FROM failures ORDER BY id DESC LIMIT 12")) as StatusModel["failures"];
  const hb = (await get("SELECT at FROM heartbeat WHERE name = 'agent'")) as { at: string } | undefined;
  const llmCalls = ((await get("SELECT COUNT(*) AS n FROM llm_usage")) as { n: number }).n;
  const since = new Date(Date.now() - 86400000).toISOString();
  const cgCalls24h = ((await get("SELECT COUNT(*) AS n FROM evidence WHERE created_at > ? AND step_json LIKE '%\"kind\":\"fetch\"%'", since)) as { n: number }).n;
  const apiVerdicts = ((await get("SELECT COUNT(*) AS n FROM api_calls")) as { n: number }).n;
  const pendingChain = (
    (await get("SELECT COUNT(*) AS n FROM challenges WHERE (terms_hash IS NOT NULL AND lock_tx IS NULL AND status NOT IN ('CANCELLED')) OR (verdict_hash IS NOT NULL AND decide_tx IS NULL)")) as { n: number }
  ).n;
  const key = process.env.COINGECKO_API_KEY ? (process.env.COINGECKO_PLAN === "demo" ? "demo" : "pro") : "public (keyless)";
  return {
    counts,
    failures,
    llmToday: await spentTodayUsd(),
    llmTotal: (await spentTotalUsd()).usd,
    llmInput: (await spentTotalUsd()).input,
    llmOutput: (await spentTotalUsd()).output,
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

export async function groupBoard(chatId: string) {
  const g = (await get("SELECT title, tz FROM groups WHERE chat_id = ?", chatId)) as { title: string | null; tz: string | null } | undefined;
  return g ?? null;
}
