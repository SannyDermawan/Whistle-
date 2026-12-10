/**
 * x402 v2 pay-per-verdict for the Resolution API, `exact` scheme on Solana (SVM).
 * Spec: github.com/coinbase/x402 specs/x402-specification-v2.md, transports-v2/http.md,
 * schemes/exact/scheme_exact_svm.md.
 *
 * Whistle is its own sponsor: `feePayer` = `payTo` = the referee authority (merchant-sponsored fees).
 * Verification follows the scheme's static Path 1 (standard wallets). Smart-wallet Path 2 is not
 * implemented, so those payments are rejected with a layout reason.
 *
 * Test networks only. Mainnet is refused here on purpose: real-money use needs the owner's approval.
 */
import { createHash, randomBytes } from "node:crypto";
import nacl from "tweetnacl";
import { PublicKey, VersionedTransaction, type Connection, type Keypair } from "@solana/web3.js";
import { cluster } from "../solana/client";
import { nowIso, get, run, exec } from "../db";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const TOKEN_2022 = new PublicKey("TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb");
export const ATA_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const MEMO_PROGRAM = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
export const COMPUTE_BUDGET = new PublicKey("ComputeBudget111111111111111111111111111111");
export const LIGHTHOUSE = new PublicKey("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95");

export const NETWORKS = {
  devnet: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
  // No CAIP-2 genesis hash for a throwaway local validator; used for tests only.
  localnet: "solana:localnet",
} as const;
export const DEVNET_USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";

export const MAX_CU = 400_000;
export const MAX_CU_PRICE_MICROLAMPORTS = 50_000;

export interface PaymentRequirements {
  scheme: "exact";
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { feePayer: string; memo?: string; recentBlockhash?: string; lastValidBlockHeight?: string };
}

export interface PaymentRequired {
  x402Version: 2;
  error?: string;
  resource: { url: string; description: string; mimeType: string; serviceName?: string };
  accepts: PaymentRequirements[];
  extensions?: Record<string, unknown>;
}

export interface PaymentPayload {
  x402Version: 2;
  resource?: PaymentRequired["resource"];
  accepted: PaymentRequirements;
  payload: { transaction: string };
}

export interface SettleResponse {
  success: boolean;
  errorReason?: string;
  transaction: string;
  network: string;
  payer?: string;
}

export interface X402Config {
  network: string;
  asset: string;
  amount: bigint;
  payTo: PublicKey;
}

/** Enabled with X402_ENABLED=1 on devnet or localnet only. */
export function x402Config(authority: PublicKey | null): X402Config | null {
  if (process.env.X402_ENABLED !== "1" || !authority) return null;
  const c = cluster();
  if (c === "mainnet-beta") return null;
  const asset = process.env.X402_ASSET || (c === "devnet" ? DEVNET_USDC : "");
  if (!asset) return null;
  return { network: NETWORKS[c], asset, amount: BigInt(process.env.X402_AMOUNT || "20000"), payTo: authority };
}

export function ata(owner: PublicKey, mint: PublicKey, tokenProgram = TOKEN_PROGRAM): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), tokenProgram.toBuffer(), mint.toBuffer()], ATA_PROGRAM)[0];
}

/** Memo binds a payment to one exact request body, so a payment cannot be spent on another request. */
export function requestMemo(body: string): string {
  return "whistle:" + createHash("sha256").update(body).digest("hex").slice(0, 40);
}

export function requirements(cfg: X402Config, memo: string, blockhash?: { blockhash: string; lastValidBlockHeight: number }): PaymentRequirements {
  return {
    scheme: "exact",
    network: cfg.network,
    amount: cfg.amount.toString(),
    asset: cfg.asset,
    payTo: cfg.payTo.toBase58(),
    maxTimeoutSeconds: 60,
    extra: {
      feePayer: cfg.payTo.toBase58(),
      memo,
      ...(blockhash ? { recentBlockhash: blockhash.blockhash, lastValidBlockHeight: String(blockhash.lastValidBlockHeight) } : {}),
    },
  };
}

export const b64json = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
export const unb64json = <T>(s: string): T => JSON.parse(Buffer.from(s, "base64").toString("utf8")) as T;

export type Verify = { isValid: true; payer: string; tx: VersionedTransaction } | { isValid: false; invalidReason: string };

/** Scheme `exact` on SVM, static Path 1, plus the sponsor's minimal safety baseline (§2.1). Pure. */
export function verifyPayment(p: PaymentPayload, req: PaymentRequirements): Verify {
  const bad = (invalidReason: string): Verify => ({ isValid: false, invalidReason });
  if (p?.x402Version !== 2) return bad("invalid_x402_version");
  const a = p.accepted;
  if (!a || a.scheme !== "exact" || a.network !== req.network) return bad("unsupported_scheme");
  if (a.asset !== req.asset || a.payTo !== req.payTo || a.amount !== req.amount || a.extra?.feePayer !== req.extra.feePayer) return bad("invalid_payment_requirements");
  let tx: VersionedTransaction;
  try {
    tx = VersionedTransaction.deserialize(Buffer.from(p.payload?.transaction ?? "", "base64"));
  } catch {
    return bad("invalid_exact_svm_payload_transaction");
  }
  const m = tx.message;
  if (m.addressTableLookups?.length) return bad("invalid_exact_svm_payload_transaction_address_lookup_tables");
  const keys = m.staticAccountKeys;
  const feePayer = new PublicKey(req.extra.feePayer);
  if (!keys[0]?.equals(feePayer)) return bad("invalid_exact_svm_payload_transaction_fee_payer");
  // §2.1.4: exactly the fee payer and the client sign.
  if (m.header.numRequiredSignatures !== 2) return bad("invalid_exact_svm_payload_transaction_signers");
  const client = keys[1]!;
  const msgBytes = m.serialize();
  if (!nacl.sign.detached.verify(msgBytes, tx.signatures[1]!, client.toBytes())) return bad("invalid_exact_svm_payload_transaction_client_signature");

  const ixs = m.compiledInstructions;
  if (ixs.length < 3 || ixs.length > 7) return bad("invalid_exact_svm_payload_transaction_instructions_length");
  for (const ix of ixs) {
    // §2.1.1 fee payer isolation: never in an instruction's accounts, never the program.
    if (ix.programIdIndex === 0 || ix.accountKeyIndexes.includes(0)) return bad("invalid_exact_svm_payload_transaction_fee_payer_included_in_instruction_accounts");
  }
  const prog = (i: number) => keys[ixs[i]!.programIdIndex]!;
  // 1, 2: compute budget limit and price, bounded.
  const cu0 = Buffer.from(ixs[0]!.data);
  const cu1 = Buffer.from(ixs[1]!.data);
  if (!prog(0).equals(COMPUTE_BUDGET) || cu0[0] !== 2 || cu0.length !== 5) return bad("invalid_exact_svm_payload_transaction_instructions_compute_limit_instruction");
  if (!prog(1).equals(COMPUTE_BUDGET) || cu1[0] !== 3 || cu1.length !== 9) return bad("invalid_exact_svm_payload_transaction_instructions_compute_price_instruction");
  if (cu0.readUInt32LE(1) > MAX_CU) return bad("invalid_exact_svm_payload_transaction_instructions_compute_limit_too_high");
  if (cu1.readBigUInt64LE(1) > BigInt(MAX_CU_PRICE_MICROLAMPORTS)) return bad("invalid_exact_svm_payload_transaction_instructions_compute_price_instruction_too_high");
  // 3: TransferChecked to the payTo ATA.
  const t = ixs[2]!;
  const tp = prog(2);
  const td = Buffer.from(t.data);
  if (!(tp.equals(TOKEN_PROGRAM) || tp.equals(TOKEN_2022)) || td[0] !== 12 || td.length !== 10 || t.accountKeyIndexes.length < 4) return bad("invalid_exact_svm_payload_transaction_instruction_not_spl_token_transfer_checked");
  const [src, mint, dest, auth] = t.accountKeyIndexes.map((i) => keys[i]!);
  if (!mint!.equals(new PublicKey(req.asset))) return bad("invalid_exact_svm_payload_transaction_mint_mismatch");
  if (!dest!.equals(ata(new PublicKey(req.payTo), mint!, tp))) return bad("invalid_exact_svm_payload_transaction_recipient_mismatch");
  if (td.readBigUInt64LE(1) < BigInt(req.amount)) return bad("invalid_exact_svm_payload_transaction_amount_mismatch");
  if (auth!.equals(feePayer) || src!.equals(ata(feePayer, mint!, tp))) return bad("invalid_exact_svm_payload_transaction_fee_payer_transferring_funds");
  // 4..7: only Memo or Lighthouse; exactly one memo, matching extra.memo when set.
  const memos: string[] = [];
  for (let i = 3; i < ixs.length; i++) {
    const p = prog(i);
    if (p.equals(MEMO_PROGRAM)) memos.push(Buffer.from(ixs[i]!.data).toString("utf8"));
    else if (!p.equals(LIGHTHOUSE)) return bad("invalid_exact_svm_payload_unknown_optional_instruction");
  }
  if (memos.length !== 1) return bad("invalid_exact_svm_payload_memo_count");
  if (req.extra.memo !== undefined && memos[0] !== req.extra.memo) return bad("invalid_exact_svm_payload_memo_mismatch");
  // Remaining transfers (more than one matching) are impossible in Path 1: exactly one token instruction.
  return { isValid: true, payer: client.toBase58(), tx };
}

// ---- settlement ----

const inflight = new Map<string, number>();

let tableReady: Promise<void> | null = null;
function ensureTable(): Promise<void> {
  return (tableReady ??= exec("CREATE TABLE IF NOT EXISTS x402_payments (signature TEXT PRIMARY KEY, memo TEXT NOT NULL, payer TEXT NOT NULL, amount TEXT NOT NULL, asset TEXT NOT NULL, network TEXT NOT NULL, verdict_id TEXT, created_at TEXT NOT NULL)").catch((e) => {
    tableReady = null;
    throw e;
  }));
}

/** Sign as fee payer and submit. Duplicate submissions are refused (scheme's recommended mitigation). */
export async function settlePayment(conn: Connection, sponsor: Keypair, v: Extract<Verify, { isValid: true }>, req: PaymentRequirements): Promise<SettleResponse> {
  await ensureTable();
  const key = Buffer.from(v.tx.signatures[1]!).toString("hex");
  const now = Date.now();
  for (const [k, t] of inflight) if (now - t > 120_000) inflight.delete(k);
  if (inflight.has(key)) return { success: false, errorReason: "duplicate_settlement", transaction: "", network: req.network, payer: v.payer };
  inflight.set(key, now);
  v.tx.sign([sponsor]);
  const sig = Buffer.from(v.tx.signatures[0]!);
  const bs58sig = (await import("bs58")).default.encode(sig);
  if ((await get("SELECT 1 FROM x402_payments WHERE signature = ?", bs58sig))) return { success: false, errorReason: "duplicate_settlement", transaction: bs58sig, network: req.network, payer: v.payer };
  try {
    const s = await conn.sendRawTransaction(v.tx.serialize(), { skipPreflight: false, preflightCommitment: "confirmed" });
    const r = await conn.confirmTransaction(s, "confirmed");
    if (r.value.err) return { success: false, errorReason: "transaction_failed", transaction: s, network: req.network, payer: v.payer };
    (await run("INSERT INTO x402_payments (signature, memo, payer, amount, asset, network, created_at) VALUES (?,?,?,?,?,?,?)", s, req.extra.memo ?? "", v.payer, req.amount, req.asset, req.network, nowIso()));
    return { success: true, transaction: s, network: req.network, payer: v.payer };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, errorReason: /blockhash/i.test(msg) ? "transaction_expired" : /insufficient/i.test(msg) ? "insufficient_funds" : "transaction_failed", transaction: "", network: req.network, payer: v.payer };
  }
}

export async function markPaidVerdict(signature: string, verdictId: string): Promise<void> {
  await ensureTable();
  (await run("UPDATE x402_payments SET verdict_id = ? WHERE signature = ?", verdictId, signature));
}

/** A settled payment whose verdict was never delivered (resolution failed after settling). */
export async function unusedCredit(memo: string): Promise<string | null> {
  await ensureTable();
  const r = (await get("SELECT signature FROM x402_payments WHERE memo = ? AND verdict_id IS NULL ORDER BY created_at LIMIT 1", memo)) as { signature: string } | undefined;
  return r?.signature ?? null;
}

export async function paymentStats(): Promise<{ count: number; amount: string }> {
  await ensureTable();
  const r = (await get("SELECT COUNT(*) n, COALESCE(SUM(CAST(amount AS INTEGER)),0) a FROM x402_payments")) as { n: number; a: number };
  return { count: Number(r.n), amount: String(r.a) };
}

/** Random fallback memo, as the scheme requires when none is given. */
export const randomMemo = () => randomBytes(16).toString("hex");
