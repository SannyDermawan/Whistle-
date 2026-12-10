/**
 * Creates the demo challenge for the video: Andi vs Budi in "Degen Jaksel", BONK, deadline in the past,
 * settled from real CoinGecko data. Run: npx tsx scripts/seed-demo.ts [--chain] [--deadline 2026-12-09T13:00:00Z] [--threshold 0.00003]
 * The challenge walks the real state machine with simulated clock times; only the data fetches are "now".
 */
import { loadEnv } from "../src/env";
loadEnv();

import * as svc from "../src/agent/service";
import { upsertGroup, getChallenge, updateChallenge } from "../src/agent/store";
import { fmtLocal } from "../src/agent/time";

const arg = (k: string) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  if (!process.argv.includes("--chain")) svc.setChain(null);
  const chat = arg("--chat") ?? "-1009990001";
  await upsertGroup(chat, "Degen Jaksel (demo)");
  const andi = { tg_id: "900001", username: "andi_demo" };
  const budi = { tg_id: "900002", username: "budi_demo" };
  const token = arg("--token") ?? "BONK";

  // Default deadline: the most recent 20:00 WIB (13:00 UTC) at least 2 hours ago.
  let deadline = arg("--deadline");
  if (!deadline) {
    const d = new Date();
    d.setUTCHours(13, 0, 0, 0);
    if (d.getTime() > Date.now() - 2 * 3600e3) d.setUTCDate(d.getUTCDate() - 1);
    deadline = d.toISOString();
  }
  const D = Date.parse(deadline);
  let threshold = arg("--threshold");
  if (!threshold) {
    // A round number just above the current price, like people actually say.
    const { candidates } = await (await import("../src/core/market")).findTokenCandidates(svc.cg(), token);
    const mint = candidates[0]!.mint;
    const p = Number((await svc.cg().tokenPrice(mint)).data.data.attributes.token_prices[mint]);
    const mag = Math.pow(10, Math.floor(Math.log10(p)) - 1);
    threshold = (Math.ceil((p * 1.03) / mag) * mag).toPrecision(2).replace(/\.?0+$/, "");
    if (threshold.includes("e")) threshold = Number(threshold).toFixed(12).replace(/0+$/, "");
  }
  const local = fmtLocal(deadline, "Asia/Jakarta");
  const dayId = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"][new Date(D + 7 * 3600e3).getUTCDay()];
  const text = `${token} tembus ${threshold.replace(".", ",")} ${dayId} jam 20:00 WIB`;
  console.log(`Demo: "${text}" · deadline ${deadline} (${local})`);

  const t0 = D - 3 * 3600e3;
  let out: Awaited<ReturnType<typeof svc.createChallenge>> | Awaited<ReturnType<typeof svc.answerByIndex>> = await svc.createChallenge(chat, andi, text, t0);
  let guard = 0;
  while (out.kind === "question" && guard++ < 3) {
    console.log(`  Q: ${out.text} -> ${out.options[0]?.label}`);
    out = await svc.answerByIndex(out.id, andi, 0, t0 + 60e3);
  }
  if (out.kind !== "open") throw new Error(`Draft did not open: ${JSON.stringify(out)}`);
  const id = out.id;
  await svc.setPoints(id, andi, 25);
  const acc = await svc.accept(id, budi, t0 + 5 * 60e3);
  if (!acc.ok) throw new Error(`accept failed: ${acc.reason}`);
  console.log(`  locked ${id}`);
  const res = await svc.resolveChallenge(id, D + 4 * 60e3);
  console.log(`  resolve: ${res}`);
  if (process.argv.includes("--final")) {
    const row = (await getChallenge(id))!;
    const v = JSON.parse(row.verdict_json!).verdict;
    await svc.finalize(id, v.outcome);
  }
  // Keep the timeline consistent with the simulated clock (the proof page shows these).
  const iso = (ms: number) => new Date(ms).toISOString();
  const cur = (await getChallenge(id))!;
  await updateChallenge(id, {
    created_at: iso(t0),
    locked_at: iso(t0 + 5 * 60e3),
    ...(cur.decided_at ? { decided_at: iso(D + 4 * 60e3) } : {}),
    ...(cur.final_at ? { final_at: iso(D + 65 * 60e3) } : {}),
  });
  const row = (await getChallenge(id))!;
  console.log(`  status ${row.status} · verdict ${row.verdict_json ? JSON.parse(row.verdict_json).verdict.outcome : "-"}`);
  console.log(`  proof: ${(process.env.PUBLIC_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/c/${id}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
