/** Create a community contest from the command line (same as /contest in a group).
 *   npx tsx scripts/new-contest.ts "<chat id>" "<group title>" "JUP Sunday 20:00 WIB prize 0.5 SOL" */
import { loadEnv } from "../src/env";
loadEnv();
import * as k from "../src/agent/contest";
import { upsertGroup } from "../src/agent/store";

const [chat = "-1009990004", title = "DePIN community (demo)", text = "JUP Sunday 20:00 WIB prize 0.5 SOL"] = process.argv.slice(2);
await upsertGroup(chat, title);
const r = await k.createContest(chat, { tg_id: "800001", username: "depin_project" }, text);
console.log(r.ok ? `${(process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/k/${r.id}` : r.reason);
