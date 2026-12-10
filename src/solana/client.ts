/**
 * Minimal client for the Whistle Anchor program (instructions encoded by hand: 8-byte Anchor
 * discriminator + Borsh fields), so the agent needs no generated client.
 */
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import bs58 from "bs58";
import { createHash } from "node:crypto";

export const DEFAULT_PROGRAM_ID = "D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw";

export function programId(): PublicKey {
  return new PublicKey(process.env.WHISTLE_PROGRAM_ID || DEFAULT_PROGRAM_ID);
}

export function cluster(): "devnet" | "mainnet-beta" | "localnet" {
  const c = process.env.SOLANA_CLUSTER || "devnet";
  return c === "mainnet-beta" || c === "localnet" ? c : "devnet";
}

export function rpcUrl(): string {
  if (process.env.SOLANA_RPC_URL) return process.env.SOLANA_RPC_URL;
  if (cluster() === "localnet") return "http://127.0.0.1:8899";
  return cluster() === "mainnet-beta" ? "https://api.mainnet-beta.solana.com" : "https://api.devnet.solana.com";
}

export function explorerTx(sig: string): string {
  const c = cluster();
  return `https://explorer.solana.com/tx/${sig}${c === "mainnet-beta" ? "" : c === "localnet" ? "?cluster=custom" : "?cluster=devnet"}`;
}

export function explorerAddress(addr: string): string {
  const c = cluster();
  return `https://explorer.solana.com/address/${addr}${c === "mainnet-beta" ? "" : "?cluster=devnet"}`;
}

export function loadAuthority(): Keypair | null {
  const s = process.env.SOLANA_AUTHORITY_SECRET;
  if (!s) return null;
  try {
    if (s.trim().startsWith("[")) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(s)));
    return Keypair.fromSecretKey(bs58.decode(s.trim()));
  } catch {
    throw new Error("SOLANA_AUTHORITY_SECRET is not a valid secret key");
  }
}

function disc(name: string): Buffer {
  return createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);
}

function i64(n: number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigInt64LE(BigInt(n));
  return b;
}

function u64(n: bigint | number): Buffer {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(BigInt(n));
  return b;
}

export function hex32(h: string): Buffer {
  const b = Buffer.from(h, "hex");
  if (b.length !== 32) throw new Error("expected 32-byte hex hash");
  return b;
}

/** Challenge ids are 16 bytes: we use the first 16 bytes of sha256(id) so any string id works. */
export function id16(id: string): Buffer {
  return createHash("sha256").update(id).digest().subarray(0, 16);
}

export function challengePda(id: string, pid = programId()): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("challenge"), id16(id)], pid)[0];
}

export function contestPdas(id: string, pid = programId()): { contest: PublicKey; vault: PublicKey } {
  const contest = PublicKey.findProgramAddressSync([Buffer.from("contest"), id16(id)], pid)[0];
  const vault = PublicKey.findProgramAddressSync([Buffer.from("vault"), contest.toBuffer()], pid)[0];
  return { contest, vault };
}

export const OUTCOME_CODE = { WIN_A: 1, WIN_B: 2, NO_CONTEST: 3 } as const;

export class WhistleChain {
  constructor(
    public conn: Connection,
    public authority: Keypair,
    public pid: PublicKey = programId(),
  ) {}

  static fromEnv(): WhistleChain | null {
    const kp = loadAuthority();
    if (!kp) return null;
    return new WhistleChain(new Connection(rpcUrl(), "confirmed"), kp);
  }

  private async send(ix: TransactionInstruction, signers: Keypair[] = [this.authority]): Promise<string> {
    const tx = new Transaction().add(ix);
    return sendAndConfirmTransaction(this.conn, tx, signers, { commitment: "confirmed" });
  }

  lockIx(id: string, termsHash: string, deadline: number): TransactionInstruction {
    return new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: this.authority.publicKey, isSigner: true, isWritable: true },
        { pubkey: challengePda(id, this.pid), isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([disc("lock_challenge"), id16(id), hex32(termsHash), i64(deadline)]),
    });
  }

  lock(id: string, termsHash: string, deadline: number): Promise<string> {
    return this.send(this.lockIx(id, termsHash, deadline));
  }

  private refereeIx(name: "decide" | "finalize", id: string, hash: string, outcome: number): TransactionInstruction {
    return new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: this.authority.publicKey, isSigner: true, isWritable: false },
        { pubkey: challengePda(id, this.pid), isSigner: false, isWritable: true },
      ],
      data: Buffer.concat([disc(name), hex32(hash), Buffer.from([outcome])]),
    });
  }

  decide(id: string, verdictHash: string, outcome: number): Promise<string> {
    return this.send(this.refereeIx("decide", id, verdictHash, outcome));
  }

  finalize(id: string, finalHash: string, outcome: number): Promise<string> {
    return this.send(this.refereeIx("finalize", id, finalHash, outcome));
  }

  async readChallenge(id: string): Promise<null | {
    termsHash: string;
    verdictHash: string;
    finalHash: string;
    deadline: number;
    status: number;
    outcome: number;
  }> {
    const acc = await this.conn.getAccountInfo(challengePda(id, this.pid));
    if (!acc) return null;
    const d = acc.data;
    // 8 disc | 32 authority | 16 id | 32 terms | 32 verdict | 32 final | 8 deadline | 8 locked | 8 decided | 8 final | 1 status | 1 outcome | 1 bump
    let o = 8 + 32 + 16;
    const termsHash = d.subarray(o, o + 32).toString("hex");
    o += 32;
    const verdictHash = d.subarray(o, o + 32).toString("hex");
    o += 32;
    const finalHash = d.subarray(o, o + 32).toString("hex");
    o += 32;
    const deadline = Number(d.readBigInt64LE(o));
    o += 32;
    const status = d[o]!;
    const outcome = d[o + 1]!;
    return { termsHash, verdictHash, finalHash, deadline, status, outcome };
  }

  // ---------- contests ----------

  createContest(organizer: Keypair, id: string, termsHash: string, deadline: number, referee: PublicKey): Promise<string> {
    const { contest, vault } = contestPdas(id, this.pid);
    const ix = new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: organizer.publicKey, isSigner: true, isWritable: true },
        { pubkey: contest, isSigner: false, isWritable: true },
        { pubkey: vault, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([disc("create_contest"), id16(id), hex32(termsHash), i64(deadline), referee.toBuffer()]),
    });
    return this.send(ix, [organizer]);
  }

  fundContest(funder: Keypair, id: string, lamports: bigint | number): Promise<string> {
    const { contest, vault } = contestPdas(id, this.pid);
    const ix = new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: funder.publicKey, isSigner: true, isWritable: true },
        { pubkey: contest, isSigner: false, isWritable: true },
        { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([disc("fund_contest"), u64(lamports)]),
    });
    return this.send(ix, [funder]);
  }

  finalizeContest(id: string, verdictHash: string): Promise<string> {
    const { contest } = contestPdas(id, this.pid);
    const ix = new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: this.authority.publicKey, isSigner: true, isWritable: false },
        { pubkey: contest, isSigner: false, isWritable: true },
      ],
      data: Buffer.concat([disc("finalize_contest"), hex32(verdictHash)]),
    });
    return this.send(ix);
  }

  pay(id: string, recipient: PublicKey, lamports: bigint | number): Promise<string> {
    const { contest, vault } = contestPdas(id, this.pid);
    const ix = new TransactionInstruction({
      programId: this.pid,
      keys: [
        { pubkey: this.authority.publicKey, isSigner: true, isWritable: false },
        { pubkey: contest, isSigner: false, isWritable: true },
        { pubkey: vault, isSigner: false, isWritable: true },
        { pubkey: recipient, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.concat([disc("pay"), u64(lamports)]),
    });
    return this.send(ix);
  }

  async vaultBalance(id: string): Promise<number> {
    return this.conn.getBalance(contestPdas(id, this.pid).vault);
  }
}

/**
 * Unsigned transaction the organizer signs in their own wallet: create the contest account and fund
 * its vault in one go. The referee (Whistle's authority) is recorded as the only account that can
 * finalize and pay.
 */
export async function contestFundTx(
  conn: Connection,
  organizer: PublicKey,
  id: string,
  termsHash: string,
  deadline: number,
  referee: PublicKey,
  lamports: bigint | number,
  pid = programId(),
): Promise<Transaction> {
  const { contest, vault } = contestPdas(id, pid);
  const create = new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: organizer, isSigner: true, isWritable: true },
      { pubkey: contest, isSigner: false, isWritable: true },
      { pubkey: vault, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc("create_contest"), id16(id), hex32(termsHash), i64(deadline), referee.toBuffer()]),
  });
  const fund = new TransactionInstruction({
    programId: pid,
    keys: [
      { pubkey: organizer, isSigner: true, isWritable: true },
      { pubkey: contest, isSigner: false, isWritable: true },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([disc("fund_contest"), u64(lamports)]),
  });
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: organizer, blockhash, lastValidBlockHeight }).add(create, fund);
  return tx;
}

/** Contest account fields the server checks before opening entries. */
export async function readContest(conn: Connection, id: string, pid = programId()): Promise<null | { organizer: string; referee: string; termsHash: string; deadline: number; funded: number; paid: number; status: number }> {
  const acc = await conn.getAccountInfo(contestPdas(id, pid).contest);
  if (!acc) return null;
  const d = acc.data;
  // 8 disc | 32 organizer | 32 referee | 16 id | 32 terms | 32 verdict | 8 deadline | 8 funded | 8 paid | 1 status
  let o = 8;
  const organizer = new PublicKey(d.subarray(o, o + 32)).toBase58();
  o += 32;
  const referee = new PublicKey(d.subarray(o, o + 32)).toBase58();
  o += 32 + 16;
  const termsHash = d.subarray(o, o + 32).toString("hex");
  o += 64;
  const deadline = Number(d.readBigInt64LE(o));
  const funded = Number(d.readBigUInt64LE(o + 8));
  const paid = Number(d.readBigUInt64LE(o + 16));
  const status = d[o + 24]!;
  return { organizer, referee, termsHash, deadline, funded, paid, status };
}
