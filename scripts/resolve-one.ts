/** Re-run resolution for one challenge now (ignores the retry timer). npx tsx scripts/resolve-one.ts <id> [--final] */
import { loadEnv } from "../src/env";
loadEnv();
import * as svc from "../src/agent/service";
import { getChallenge, updateChallenge } from "../src/agent/store";

const id = process.argv[2]!;
if (!process.argv.includes("--chain")) svc.setChain(null);
await updateChallenge(id, { next_attempt_at: null });
const r = await svc.resolveChallenge(id);
console.log("resolve:", r, (await getChallenge(id))?.last_error ?? "");
if (r === "decided" && process.argv.includes("--final")) {
  const row = (await getChallenge(id))!;
  await svc.finalize(id, JSON.parse(row.verdict_json!).verdict.outcome);
}
console.log("status:", (await getChallenge(id))?.status);
