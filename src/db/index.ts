/**
 * Storage. libSQL (SQLite-compatible): a local file in development, Turso in hosted deploys.
 * Set TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) to use Turso; otherwise WHISTLE_DB (default data/whistle.db).
 * Privacy: only Telegram IDs, usernames and challenge text are stored. No other chat content.
 */
import "../net";
import type { Client, InValue } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  tg_id TEXT PRIMARY KEY,
  username TEXT,
  wallet TEXT,
  lang TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS groups (
  chat_id TEXT PRIMARY KEY,
  title TEXT,
  tz TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  status TEXT NOT NULL,
  source_text TEXT NOT NULL,
  draft_json TEXT,
  clarify_json TEXT,
  terms_json TEXT,
  terms_hash TEXT,
  challenger_id TEXT NOT NULL,
  opponent_id TEXT,
  points INTEGER NOT NULL DEFAULT 10,
  message_id INTEGER,
  deadline_utc TEXT,
  locked_at TEXT,
  lock_tx TEXT,
  verdict_json TEXT,
  verdict_hash TEXT,
  decided_at TEXT,
  decide_tx TEXT,
  dispute_json TEXT,
  final_json TEXT,
  final_hash TEXT,
  final_at TEXT,
  final_tx TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_error TEXT,
  contest_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ch_status ON challenges(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_ch_chat ON challenges(chat_id);
CREATE TABLE IF NOT EXISTS evidence (
  challenge_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  phase TEXT NOT NULL,
  step_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (challenge_id, seq)
);
CREATE TABLE IF NOT EXISTS points_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tg_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  week TEXT NOT NULL,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  challenge_id TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (tg_id, challenge_id, reason)
);
CREATE TABLE IF NOT EXISTS http_cache (
  key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  status INTEGER NOT NULL,
  fetched_at TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS failures (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scope TEXT NOT NULL,
  ref TEXT,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS llm_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  purpose TEXT NOT NULL,
  model TEXT NOT NULL,
  ref TEXT,
  input_tokens INTEGER NOT NULL,
  output_tokens INTEGER NOT NULL,
  cost_usd REAL NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contests (
  id TEXT PRIMARY KEY,
  chat_id TEXT,
  title TEXT NOT NULL,
  organizer TEXT NOT NULL,
  token_json TEXT NOT NULL,
  pools_json TEXT NOT NULL,
  deadline_utc TEXT NOT NULL,
  entries_close_utc TEXT NOT NULL,
  prize_lamports INTEGER NOT NULL,
  status TEXT NOT NULL,
  terms_hash TEXT,
  create_tx TEXT,
  fund_tx TEXT,
  verdict_json TEXT,
  verdict_hash TEXT,
  final_tx TEXT,
  pay_tx TEXT,
  winner_tg TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contest_entries (
  contest_id TEXT NOT NULL,
  tg_id TEXT NOT NULL,
  username TEXT,
  guess TEXT NOT NULL,
  wallet TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (contest_id, tg_id)
);
CREATE TABLE IF NOT EXISTS wallet_nonces (
  nonce TEXT PRIMARY KEY,
  tg_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS heartbeat (
  name TEXT PRIMARY KEY,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS outbox (
  challenge_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  sent_at TEXT,
  PRIMARY KEY (challenge_id, kind)
);
CREATE TABLE IF NOT EXISTS api_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  verdict_id TEXT NOT NULL,
  request_json TEXT NOT NULL,
  verdict_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

type G = typeof globalThis & { __whistleDb?: Promise<Client> };
export type Arg = InValue | undefined;

export function dbPath(): string {
  // Relative paths resolve against the working directory (kept relative so the build does not trace the project).
  return process.env.WHISTLE_DB ?? "data/whistle.db";
}

export function dbUrl(): string {
  if (process.env.TURSO_DATABASE_URL) return process.env.TURSO_DATABASE_URL;
  const p = dbPath();
  return p === ":memory:" ? "file::memory:" : "file:" + p.replace(/\\/g, "/");
}

async function open(): Promise<Client> {
  const url = dbUrl();
  const local = url.startsWith("file:");
  if (local && url !== "file::memory:") mkdirSync(/* turbopackIgnore: true */ dirname(url.slice(5)), { recursive: true });
  // The local-file driver needs a native SQLite binary that serverless hosts do not ship; Turso needs only HTTP.
  const { createClient } = local ? await import("@libsql/client") : await import("@libsql/client/http");
  const c = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN, intMode: "number" });
  if (local && url !== "file::memory:") {
    await c.execute("PRAGMA journal_mode = WAL");
    await c.execute("PRAGMA busy_timeout = 5000");
  }
  await c.executeMultiple(SCHEMA);
  await migrate(c);
  return c;
}

export function client(): Promise<Client> {
  const g = globalThis as G;
  if (!g.__whistleDb) g.__whistleDb = open().catch((e) => {
    g.__whistleDb = undefined;
    throw e;
  });
  return g.__whistleDb;
}

/** Close and forget the shared client (tests). */
export async function resetDb(): Promise<void> {
  const g = globalThis as G;
  const p = g.__whistleDb;
  g.__whistleDb = undefined;
  if (p) (await p.catch(() => null))?.close();
}

const clean = (args: Arg[]): InValue[] => args.map((a) => (a === undefined ? null : a));

export async function all<T = Record<string, unknown>>(sql: string, ...args: Arg[]): Promise<T[]> {
  const rs = await (await client()).execute({ sql, args: clean(args) });
  return rs.rows.map((r) => Object.fromEntries(rs.columns.map((c, i) => [c, r[i]])) as T);
}

export async function get<T = Record<string, unknown>>(sql: string, ...args: Arg[]): Promise<T | undefined> {
  return (await all<T>(sql, ...args))[0];
}

export async function run(sql: string, ...args: Arg[]): Promise<{ changes: number; lastId: number | null }> {
  const rs = await (await client()).execute({ sql, args: clean(args) });
  return { changes: rs.rowsAffected, lastId: rs.lastInsertRowid == null ? null : Number(rs.lastInsertRowid) };
}

export async function exec(sql: string): Promise<void> {
  await (await client()).executeMultiple(sql);
}

/** Additive column migrations for databases created by older builds. */
const COLUMNS: Array<[string, string, string]> = [
  ["contests", "organizer_wallet", "TEXT"],
  ["contests", "message_id", "INTEGER"],
  ["contests", "decided_at", "TEXT"],
  ["contests", "final_at", "TEXT"],
  ["contests", "final_json", "TEXT"],
  ["contests", "dispute_json", "TEXT"],
  ["contests", "refund_tx", "TEXT"],
  ["contests", "last_error", "TEXT"],
  ["contests", "attempts", "INTEGER NOT NULL DEFAULT 0"],
  ["contests", "next_attempt_at", "TEXT"],
  ["contests", "lang", "TEXT"],
  ["contests", "updated_at", "TEXT"],
];

async function migrate(c: Client): Promise<void> {
  for (const [table, col, type] of COLUMNS) {
    const rs = await c.execute(`PRAGMA table_info(${table})`);
    const names = rs.rows.map((r) => String(r[rs.columns.indexOf("name")]));
    if (!names.includes(col)) await c.execute(`ALTER TABLE ${table} ADD COLUMN ${col} ${type}`);
  }
}

export function nowIso(): string {
  return new Date().toISOString();
}

export async function logFailure(scope: string, ref: string | null, err: unknown): Promise<void> {
  const message = err instanceof Error ? err.message : String(err);
  try {
    await run("INSERT INTO failures (scope, ref, message, created_at) VALUES (?,?,?,?)", scope, ref, message.slice(0, 500), nowIso());
  } catch {
    /* never throw from the failure logger */
  }
}
