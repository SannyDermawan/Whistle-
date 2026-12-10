import { NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getContest } from "@/src/agent/contest";
import { chain } from "@/src/agent/service";
import { contestFundTx } from "@/src/solana/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Unsigned create+fund transaction for the organizer's wallet to sign. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getContest(id);
  if (!c) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (c.status !== "AWAITING_FUNDS") return NextResponse.json({ error: "This contest is not waiting for funds." }, { status: 409 });
  const ch = chain();
  if (!ch) return NextResponse.json({ error: "Solana is not configured on this server." }, { status: 503 });
  let wallet: PublicKey;
  try {
    wallet = new PublicKey(new URL(req.url).searchParams.get("wallet") ?? "");
  } catch {
    return NextResponse.json({ error: "wallet must be a Solana address" }, { status: 400 });
  }
  const tx = await contestFundTx(ch.conn, wallet, c.id, c.terms_hash!, Math.floor(Date.parse(c.deadline_utc) / 1000), ch.authority.publicKey, c.prize_lamports);
  return NextResponse.json({ tx: tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64"), rpc: ch.conn.rpcEndpoint });
}
