/** Load .env if present (Node built-in). Values already in the environment win. */
import { existsSync } from "node:fs";
import "./net";

export function loadEnv(file = ".env"): void {
  if (!existsSync(file)) return;
  try {
    process.loadEnvFile(file);
  } catch {
    /* malformed .env: ignore, never print its contents */
  }
}
