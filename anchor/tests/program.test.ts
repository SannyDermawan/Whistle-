/**
 * End-to-end test of the deployed Whistle program through the same TypeScript client the agent uses.
 * Runs against a local validator (or devnet when SOLANA_CLUSTER=devnet and the authority is funded).
 *
 *   wsl: solana-test-validator --reset --bpf-program <PROGRAM_ID> anchor/build/whistle.so
 *   SOLANA_CLUSTER=localnet npm run test:program
 *
 * The Rust LiteSVM tests (anchor/programs/whistle/tests) cover the same rules at the program level.
 */
import { loadEnv } from "../../src/env";
loadEnv();
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { WhistleChain, OUTCOME_CODE, cluster, rpcUrl, explorerTx } from "../../src/solana/client";
import { sha256Hex } from "../../src/core/canonical";

const chain = WhistleChain.fromEnv();
if (!chain) throw new Error("SOLANA_AUTHORITY_SECRET is not set");
const results: Array<{ name: string; ok: boolean; detail: string }> = [];
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function expectOk(name: string, f: () => Promise<string>) {
  try {
    const sig = await f();
    results.push({ name, ok: true, detail: explorerTx(sig) });
  } catch (e) {
    results.push({ name, ok: false, detail: String(e instanceof Error ? e.message : e).slice(0, 200) });
  }
}

async function expectFail(name: string, code: string, f: () => Promise<string>) {
  try {
    await f();
    results.push({ name, ok: false, detail: "transaction succeeded but should have failed" });
  } catch (e) {
    const logs = (e as { transactionLogs?: string[]; logs?: string[] }).transactionLogs ?? (e as { logs?: string[] }).logs ?? [];
    const text = `${e instanceof Error ? e.message : e} ${logs.join(" ")}`;
    results.push({ name, ok: text.includes(code), detail: text.includes(code) ? `rejected with ${code}` : text.slice(0, 240) });
  }
}

async function chainNow(): Promise<number> {
  const slot = await chain!.conn.getSlot();
  return (await chain!.conn.getBlockTime(slot)) ?? Math.floor(Date.now() / 1000);
}

async function main() {
  console.log(`cluster ${cluster()} · ${rpcUrl()} · authority ${chain!.authority.publicKey.toBase58()}`);
  const bal = await chain!.conn.getBalance(chain!.authority.publicKey);
  if (bal < 0.5 * LAMPORTS_PER_SOL) {
    if (cluster() === "localnet") {
      await chain!.conn.confirmTransaction(await chain!.conn.requestAirdrop(chain!.authority.publicKey, 5 * LAMPORTS_PER_SOL), "confirmed");
    } else throw new Error(`authority balance ${bal / LAMPORTS_PER_SOL} SOL is too low`);
  }

  const id = `e2e-${Date.now().toString(36)}`;
  const deadline = (await chainNow()) + 8;
  const h = (s: string) => sha256Hex(s);
  await expectOk("lock_challenge", () => chain!.lock(id, h("terms"), deadline));
  await expectFail("decide before the deadline fails", "BeforeDeadline", () => chain!.decide(id, h("verdict"), OUTCOME_CODE.WIN_A));
  while ((await chainNow()) <= deadline) await wait(1500);
  await expectOk("decide after the deadline", () => chain!.decide(id, h("verdict"), OUTCOME_CODE.WIN_A));
  await expectFail("decide twice fails", "AlreadyDecided", () => chain!.decide(id, h("verdict2"), OUTCOME_CODE.WIN_B));
  await expectFail("final that flips A to B fails", "OutcomeFlip", () => chain!.finalize(id, h("final"), OUTCOME_CODE.WIN_B));
  await expectOk("finalize (upheld)", () => chain!.finalize(id, h("final"), OUTCOME_CODE.WIN_A));
  const acc = await chain!.readChallenge(id);
  results.push({ name: "account stores the hashes", ok: acc?.termsHash === h("terms") && acc?.verdictHash === h("verdict") && acc?.finalHash === h("final"), detail: JSON.stringify(acc) });

  // community contest escrow
  const cid = `c-${Date.now().toString(36)}`;
  const cdl = (await chainNow()) + 8;
  const winner = Keypair.generate().publicKey;
  await expectOk("create_contest", () => chain!.createContest(chain!.authority, cid, h("contest terms"), cdl, chain!.authority.publicKey));
  await expectOk("fund_contest 0.2 SOL", () => chain!.fundContest(chain!.authority, cid, 0.2 * LAMPORTS_PER_SOL));
  await expectFail("pay before final fails", "NotFinal", () => chain!.pay(cid, winner, 0.1 * LAMPORTS_PER_SOL));
  while ((await chainNow()) <= cdl) await wait(1500);
  await expectOk("finalize_contest", () => chain!.finalizeContest(cid, h("contest verdict")));
  await expectFail("pay more than the vault fails", "InsufficientVault", () => chain!.pay(cid, winner, 5 * LAMPORTS_PER_SOL));
  await expectOk("pay the winner", () => chain!.pay(cid, winner, 0.1 * LAMPORTS_PER_SOL));
  const got = await chain!.conn.getBalance(winner);
  results.push({ name: "winner received 0.1 SOL", ok: got === 0.1 * LAMPORTS_PER_SOL, detail: `${got} lamports` });

  for (const r of results) console.log(`${r.ok ? "pass" : "FAIL"}  ${r.name}\n      ${r.detail}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
