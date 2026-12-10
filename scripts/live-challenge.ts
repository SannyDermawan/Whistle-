/**
 * Opens and locks a real-time challenge (deadline a few minutes ahead) through the full service,
 * including the Solana lock. The agent loop (npm run agent) then settles it on its own.
 *   npx tsx scripts/live-challenge.ts "SOL closes above 61 in 12 minutes"
 */
import { loadEnv } from "../src/env";
loadEnv();
import * as svc from "../src/agent/service";
import { upsertGroup, getChallenge } from "../src/agent/store";

const text = process.argv[2] ?? "SOL closes above 60 in 12 minutes";
const chat = "-1009990002";
await upsertGroup(chat, "Whistle live demo");
const andi = { tg_id: "900001", username: "andi_demo" };
const budi = { tg_id: "900002", username: "budi_demo" };
let out = await svc.createChallenge(chat, andi, text);
for (let i = 0; i < 3 && out.kind === "question"; i++) {
  console.log(`Q: ${out.text} -> ${out.options[0]?.label}`);
  out = (await svc.answerByIndex(out.id, andi, 0)) as typeof out;
}
if (out.kind !== "open") throw new Error(JSON.stringify(out));
await svc.setPoints(out.id, andi, 10);
const r = await svc.accept(out.id, budi);
const row = (await getChallenge(out.id))!;
console.log(JSON.stringify({ id: out.id, accept: r, deadline: row.deadline_utc, terms_hash: row.terms_hash, lock_tx: row.lock_tx }, null, 1));
