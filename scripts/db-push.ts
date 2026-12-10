/**
 * Copy the local database (WHISTLE_DB, default data/whistle.db) into the hosted Turso database
 * (TURSO_DATABASE_URL + TURSO_AUTH_TOKEN), so the deploy starts with the existing challenges and evidence.
 * Rows are upserted by primary key; running it twice is safe. The HTTP cache is not copied.
 */
import { loadEnv } from "../src/env";
loadEnv();
import { createClient, type InStatement } from "@libsql/client";
import { client, dbPath } from "../src/db";

if (!process.env.TURSO_DATABASE_URL) throw new Error("TURSO_DATABASE_URL is not set");
const src = createClient({ url: "file:" + dbPath().replace(/\\/g, "/"), intMode: "number" });
const dst = await client(); // creates the schema on Turso if needed

const TABLES = ["users", "groups", "challenges", "evidence", "points_ledger", "failures", "llm_usage", "contests", "contest_entries", "heartbeat", "outbox", "api_calls", "x402_payments"];

for (const t of TABLES) {
  const exists = await src.execute({ sql: "SELECT name FROM sqlite_master WHERE type='table' AND name = ?", args: [t] });
  if (!exists.rows.length) continue;
  const rs = await src.execute(`SELECT * FROM ${t}`);
  if (t === "x402_payments") {
    await dst.execute("CREATE TABLE IF NOT EXISTS x402_payments (signature TEXT PRIMARY KEY, memo TEXT NOT NULL, payer TEXT NOT NULL, amount TEXT NOT NULL, asset TEXT NOT NULL, network TEXT NOT NULL, verdict_id TEXT, created_at TEXT NOT NULL)");
  }
  const cols = rs.columns;
  const stmts: InStatement[] = rs.rows.map((r) => ({
    sql: `INSERT OR REPLACE INTO ${t} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`,
    args: cols.map((_, i) => r[i] ?? null),
  }));
  for (let i = 0; i < stmts.length; i += 200) await dst.batch(stmts.slice(i, i + 200), "write");
  console.log(`${t}: ${stmts.length} rows`);
}
src.close();
dst.close();
