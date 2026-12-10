/**
 * x402 end to end on a local validator: a client with test USDC asks /api/resolve for a verdict,
 * gets 402 + PAYMENT-REQUIRED, pays with a partially signed TransferChecked, Whistle co-signs as fee
 * payer, settles, and returns the verdict with PAYMENT-RESPONSE. Then replay and body-swap are refused.
 *   SOLANA_CLUSTER=localnet WHISTLE_DB=data/x402-e2e.db npx tsx scripts/x402-e2e.ts
 */
import { loadEnv } from "../src/env";
loadEnv();
process.env.X402_ENABLED = "1";
import { Keypair, LAMPORTS_PER_SOL } from "@solana/web3.js";
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getAccount } from "@solana/spl-token";
import * as svc from "../src/agent/service";
import { unb64json, b64json, type SettleResponse, type PaymentRequired } from "../src/x402";
import { buildPayment, payingFetch } from "../src/x402/client";

const ch = svc.chain();
if (!ch || process.env.SOLANA_CLUSTER !== "localnet") throw new Error("run with SOLANA_CLUSTER=localnet and SOLANA_AUTHORITY_SECRET");
const conn = ch.conn;
const auth = ch.authority;
const check = (name: string, ok: boolean, extra = "") => console.log(`${ok ? "pass" : "FAIL"}  ${name} ${extra}`);

await conn.confirmTransaction(await conn.requestAirdrop(auth.publicKey, 5 * LAMPORTS_PER_SOL), "confirmed");
const mint = await createMint(conn, auth, auth.publicKey, null, 6);
process.env.X402_ASSET = mint.toBase58();
const client = Keypair.generate();
const clientAta = await getOrCreateAssociatedTokenAccount(conn, auth, mint, client.publicKey);
const merchantAta = await getOrCreateAssociatedTokenAccount(conn, auth, mint, auth.publicKey);
await mintTo(conn, auth, mint, clientAta.address, auth, 1_000_000); // 1 test USDC
console.log(`test USDC ${mint.toBase58()} · client ${client.publicKey.toBase58()} (0 SOL: Whistle pays the fee)`);

// Route the API URL to the real Next.js handler; everything else (CoinGecko, RPC) goes out as usual.
const { POST } = await import("../app/api/resolve/route");
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url.startsWith("http://whistle.test/")) return POST(new Request(url, { ...init, method: "POST" }));
  return realFetch(input as never, init);
}) as typeof fetch;

const D = new Date(Math.floor(Date.now() / 3600e3) * 3600e3 - 3600e3).toISOString();
const body = JSON.stringify({ token: "SOL", kind: "above_at", threshold: "60", deadline_utc: D });
const URL_ = "http://whistle.test/api/resolve";
const init = { method: "POST", headers: { "content-type": "application/json" }, body };

const first = await fetch(URL_, init);
if (first.status !== 402) console.log("first response", first.status, await first.clone().text());
const pr = unb64json<PaymentRequired>(first.headers.get("payment-required") ?? "");
check("unpaid request gets 402 + PAYMENT-REQUIRED", first.status === 402 && pr.accepts[0]?.amount === "20000", `${pr.accepts[0]?.network} amount ${pr.accepts[0]?.amount}`);

const paid = await payingFetch(URL_, init, client, 6, conn);
if (paid.status !== 200) console.log("paid response", paid.status, await paid.clone().text());
const out = (await paid.json()) as { verdict_id?: string; outcome?: string; payment?: { transaction: string } };
const sr = unb64json<SettleResponse>(paid.headers.get("payment-response") ?? b64json({}));
check("paid request returns the verdict", paid.status === 200 && !!out.verdict_id, `${out.outcome} verdict ${out.verdict_id}`);
check("PAYMENT-RESPONSE carries the settlement", sr.success === true && sr.payer === client.publicKey.toBase58(), sr.transaction?.slice(0, 20));
const m = await getAccount(conn, merchantAta.address);
const c = await getAccount(conn, clientAta.address);
check("merchant received exactly 0.02 test USDC", m.amount === 20000n, String(m.amount));
check("client paid 0.02 and no SOL", c.amount === 980000n && (await conn.getBalance(client.publicKey)) === 0, String(c.amount));

// Replay the same signed payment: refused.
const req = pr.accepts[0]!;
const fresh = await fetch(URL_, init);
const req2 = unb64json<PaymentRequired>(fresh.headers.get("payment-required")!).accepts[0]!;
const p = buildPayment(req2, client, 6, req2.extra.recentBlockhash!);
const a = await fetch(URL_, { ...init, headers: { ...init.headers, "PAYMENT-SIGNATURE": b64json(p) } });
const b = await fetch(URL_, { ...init, headers: { ...init.headers, "PAYMENT-SIGNATURE": b64json(p) } });
check("same payment used twice: second is refused", a.status === 200 && b.status === 402, `${a.status} then ${b.status}`);
// A payment made for one request cannot buy another.
const other = JSON.stringify({ token: "SOL", kind: "below_at", threshold: "60", deadline_utc: D });
const x = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json", "PAYMENT-SIGNATURE": b64json(buildPayment(req, client, 6, req.extra.recentBlockhash!)) }, body: other });
const xr = (await x.json()) as { error?: string };
check("payment bound to its request body", x.status === 402 && /memo/.test(xr.error ?? ""), xr.error);
const end = await getAccount(conn, clientAta.address);
check("client charged once per verdict", end.amount === 960000n, String(end.amount));
process.exit(0);
