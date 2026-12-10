/** x402 client for Solana `exact`: builds the partially signed payment the server's sponsor completes. */
import { randomBytes } from "node:crypto";
import { ComputeBudgetProgram, PublicKey, TransactionInstruction, TransactionMessage, VersionedTransaction, type Connection, type Keypair } from "@solana/web3.js";
import { ata, b64json, MEMO_PROGRAM, TOKEN_PROGRAM, unb64json, type PaymentPayload, type PaymentRequired, type PaymentRequirements } from "./index";

export function transferChecked(source: PublicKey, mint: PublicKey, dest: PublicKey, owner: PublicKey, amount: bigint, decimals: number, program = TOKEN_PROGRAM): TransactionInstruction {
  const data = Buffer.alloc(10);
  data[0] = 12;
  data.writeBigUInt64LE(amount, 1);
  data[9] = decimals;
  return new TransactionInstruction({
    programId: program,
    keys: [
      { pubkey: source, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: dest, isSigner: false, isWritable: true },
      { pubkey: owner, isSigner: true, isWritable: false },
    ],
    data,
  });
}

export function buildPayment(req: PaymentRequirements, payer: Keypair, decimals: number, blockhash: string, resource?: PaymentRequired["resource"]): PaymentPayload {
  const mint = new PublicKey(req.asset);
  const ixs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 20_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 }),
    transferChecked(ata(payer.publicKey, mint), mint, ata(new PublicKey(req.payTo), mint), payer.publicKey, BigInt(req.amount), decimals),
    new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(req.extra.memo ?? randomBytes(16).toString("hex"), "utf8") }),
  ];
  const msg = new TransactionMessage({ payerKey: new PublicKey(req.extra.feePayer), recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign([payer]);
  return { x402Version: 2, resource, accepted: req, payload: { transaction: Buffer.from(tx.serialize()).toString("base64") } };
}

/** fetch() that answers a 402 by paying once and retrying. */
export async function payingFetch(url: string, init: RequestInit & { body: string }, payer: Keypair, decimals: number, conn?: Connection): Promise<Response> {
  const first = await fetch(url, init);
  if (first.status !== 402) return first;
  const h = first.headers.get("payment-required");
  if (!h) return first;
  const pr = unb64json<PaymentRequired>(h);
  const req = pr.accepts.find((a) => a.scheme === "exact" && a.network.startsWith("solana:"));
  if (!req) return first;
  const bh = req.extra.recentBlockhash ?? (await conn!.getLatestBlockhash("confirmed")).blockhash;
  const payment = buildPayment(req, payer, decimals, bh, pr.resource);
  return fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), "PAYMENT-SIGNATURE": b64json(payment) } });
}
