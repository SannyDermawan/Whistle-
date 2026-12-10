/**
 * Community contest end to end on a local validator with real CoinGecko data:
 * create -> organizer deposits into escrow -> 3 members guess -> agent settles -> escrow pays the winner.
 * The clock is shifted only for the "2 hours ahead" entry rule; chain time and data are real.
 *   SOLANA_CLUSTER=localnet WHISTLE_DB=data/contest-e2e.db npx tsx scripts/contest-e2e.ts
 */
import { loadEnv } from "../src/env";
loadEnv();
import { Keypair, LAMPORTS_PER_SOL, sendAndConfirmTransaction } from "@solana/web3.js";
import * as svc from "../src/agent/service";
import * as k from "../src/agent/contest";
import { contestFundTx } from "../src/solana/client";
import { upsertUser } from "../src/agent/store";
import { resetDb } from "../src/db";

const ch = svc.chain();
if (!ch) throw new Error("SOLANA_AUTHORITY_SECRET not set");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const D = Math.ceil((Date.now() + 5 * 60000) / 60000) * 60000; // ~5 minutes ahead, on a minute
const shifted = D - 3 * 3600e3; // pretend the contest was announced 3 hours earlier
const hhmm = new Date(D).toISOString().slice(11, 16);
const day = new Date(D).toISOString().slice(0, 10);
const org = { tg_id: "800001", username: "depin_project" };

const created = await k.createContest("-1009990003", org, `SOL ${day} ${hhmm} UTC prize 0.2 SOL`, shifted);
if (!created.ok) throw new Error(created.reason);
const id = created.id;
console.log(`contest ${id} deadline ${new Date(D).toISOString()}`);

// The organizer's wallet signs create + fund (here the local authority plays the organizer).
const c0 = (await k.getContest(id))!;
const tx = await contestFundTx(ch.conn, ch.authority.publicKey, id, c0.terms_hash!, D / 1000, ch.authority.publicKey, c0.prize_lamports);
const sig = await sendAndConfirmTransaction(ch.conn, tx, [ch.authority], { commitment: "confirmed" });
console.log("funded", sig.slice(0, 16));
console.log("confirmFunding", await k.confirmFunding(id, sig));

// Members with fresh wallets guess around the current price.
const pr = await svc.cg().tokenPrice("So11111111111111111111111111111111111111112");
const p = Number(pr.data.data.attributes.token_prices["So11111111111111111111111111111111111111112"]);
const members = [0.97, 1.002, 1.05].map((f, i) => ({ u: { tg_id: `80010${i}`, username: `member${i}` }, kp: Keypair.generate(), guess: (p * f).toFixed(2) }));
for (const m of members) {
  await upsertUser(m.u.tg_id, m.u.username);
  console.log(`guess ${m.u.username} ${m.guess}`, await k.enter(id, m.u, m.guess, m.kp.publicKey.toBase58(), shifted + 60000));
}

// Let the scheduler do the rest, as in production.
while (!["DECIDED", "FINAL"].includes((await k.getContest(id))!.status)) {
  await k.contestTick(Date.now());
  await wait(15000);
}
const v = JSON.parse((await k.getContest(id))!.verdict_json!) as k.ContestVerdict;
console.log("verdict", v.outcome, v.price, v.winner?.username, v.winner?.guess);
// Skip the 60-minute dispute window for the test: finalize now (same code path the tick uses).
await k.finalizeContest(id);
const c = (await k.getContest(id))!;
console.log("final_tx", c.final_tx?.slice(0, 16), "pay_tx", c.pay_tx?.slice(0, 16), "refund_tx", c.refund_tx?.slice(0, 16), c.last_error ?? "");
if (v.winner) {
  const w = members.find((m) => m.u.tg_id === v.winner!.tg_id)!;
  const bal = await ch.conn.getBalance(w.kp.publicKey);
  console.log(`winner balance ${bal / LAMPORTS_PER_SOL} SOL ${bal === c.prize_lamports ? "pass" : "FAIL"}`);
}
await resetDb();
