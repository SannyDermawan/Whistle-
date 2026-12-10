import { describe, expect, it } from "vitest";
process.env.WHISTLE_DB = ":memory:";
import { ComputeBudgetProgram, Keypair, PublicKey, SystemProgram, TransactionInstruction, TransactionMessage, VersionedTransaction } from "@solana/web3.js";
import { ata, MEMO_PROGRAM, requestMemo, requirements, verifyPayment, type PaymentPayload } from "../src/x402";
import { buildPayment, transferChecked } from "../src/x402/client";

const merchant = Keypair.generate();
const payer = Keypair.generate();
const mint = Keypair.generate().publicKey;
const BH = "EZ3rST5dvHmbanh75jc4PuLfV96vp9fEYBVeNk4FfM1k";
const cfg = { network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1", asset: mint.toBase58(), amount: 20000n, payTo: merchant.publicKey };
const body = JSON.stringify({ token: "SOL", kind: "above_at", threshold: "60", deadline_utc: "2026-12-10T03:00:00Z" });
const req = requirements(cfg, requestMemo(body));

function custom(ixs: TransactionInstruction[], signers = [payer]): PaymentPayload {
  const msg = new TransactionMessage({ payerKey: merchant.publicKey, recentBlockhash: BH, instructions: ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  tx.sign(signers);
  return { x402Version: 2, accepted: req, payload: { transaction: Buffer.from(tx.serialize()).toString("base64") } };
}
const cu = () => [ComputeBudgetProgram.setComputeUnitLimit({ units: 20000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1 })];
const memo = (s = req.extra.memo!) => new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [], data: Buffer.from(s) });
const xfer = (amount = 20000n, to = ata(merchant.publicKey, mint), owner = payer.publicKey) => transferChecked(ata(owner, mint), mint, to, owner, amount, 6);
const reason = (p: PaymentPayload, r = req) => {
  const v = verifyPayment(p, r);
  return v.isValid ? "ok" : v.invalidReason;
};

describe("x402 exact (SVM) verification", () => {
  it("accepts a standard payment built by the client", () => {
    expect(reason(buildPayment(req, payer, 6, BH))).toBe("ok");
  });
  it("rejects underpayment, wrong recipient and wrong mint", () => {
    expect(reason(custom([...cu(), xfer(19999n), memo()]))).toMatch(/amount_mismatch/);
    expect(reason(custom([...cu(), xfer(20000n, ata(payer.publicKey, mint)), memo()]))).toMatch(/recipient_mismatch/);
    const other = Keypair.generate().publicKey;
    expect(reason(custom([...cu(), transferChecked(ata(payer.publicKey, other), other, ata(merchant.publicKey, other), payer.publicKey, 20000n, 6), memo()]))).toMatch(/mint_mismatch/);
  });
  it("binds the payment to the request body through the memo", () => {
    expect(reason(custom([...cu(), xfer(), memo(requestMemo("{}"))]))).toMatch(/memo_mismatch/);
    expect(reason(custom([...cu(), xfer(), memo(), memo()]))).toMatch(/memo_count/);
  });
  it("never lets the fee payer's funds or signature be used beyond the fee", () => {
    const drain = SystemProgram.transfer({ fromPubkey: merchant.publicKey, toPubkey: payer.publicKey, lamports: 1e9 });
    expect(reason(custom([...cu(), xfer(), drain]))).toMatch(/fee_payer/);
    expect(reason(custom([...cu(), xfer(), new TransactionInstruction({ programId: SystemProgram.programId, keys: [{ pubkey: payer.publicKey, isSigner: false, isWritable: true }], data: Buffer.alloc(4) })]))).toMatch(/unknown_optional_instruction/);
  });
  it("rejects missing compute budget, expensive priority fees, extra signers and bad client signatures", () => {
    expect(reason(custom([xfer(), memo(), memo()]))).toMatch(/compute_limit/);
    expect(reason(custom([ComputeBudgetProgram.setComputeUnitLimit({ units: 20000 }), ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000_000 }), xfer(), memo()]))).toMatch(/too_high/);
    const third = Keypair.generate();
    const extra = new TransactionInstruction({ programId: MEMO_PROGRAM, keys: [{ pubkey: third.publicKey, isSigner: true, isWritable: false }], data: Buffer.from("x") });
    expect(reason(custom([...cu(), xfer(), memo(), extra], [payer, third]))).toMatch(/signers/);
    const p = buildPayment(req, payer, 6, BH);
    const raw = Buffer.from(p.payload.transaction, "base64");
    raw[1 + 64 + 5] = raw[1 + 64 + 5]! ^ 0xff; // flip a byte of the client's signature
    expect(reason({ ...p, payload: { transaction: raw.toString("base64") } })).toMatch(/client_signature/);
  });
  it("rejects requirements the client changed", () => {
    const p = buildPayment(req, payer, 6, BH);
    expect(reason({ ...p, accepted: { ...p.accepted, amount: "1" } })).toBe("invalid_payment_requirements");
    expect(reason({ ...p, x402Version: 1 as 2 })).toBe("invalid_x402_version");
    expect(new PublicKey(req.extra.feePayer).equals(merchant.publicKey)).toBe(true);
  });
});
