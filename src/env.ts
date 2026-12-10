/** Load .env if present (Node built-in). Values already in the environment win. */
import { existsSync } from "node:fs";
import { setDefaultAutoSelectFamilyAttemptTimeout } from "node:net";

// Slow links time out on Node's default 250 ms per-address connect attempt; every entry point loads env first.
setDefaultAutoSelectFamilyAttemptTimeout(3000);

export function loadEnv(file = ".env"): void {
  if (!existsSync(file)) return;
  try {
    process.loadEnvFile(file);
  } catch {
    /* malformed .env: ignore, never print its contents */
  }
}
