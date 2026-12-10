import { NextResponse } from "next/server";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { PublicKey } from "@solana/web3.js";
import { db } from "@/src/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function linkMessage(nonce: string, wallet: string): string {
  return `Whistle: link this wallet to my Telegram account.\nWallet: ${wallet}\nNonce: ${nonce}\nThis signature costs nothing and moves no funds.`;
}

export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as { nonce?: string; wallet?: string; signature?: string } | null;
  if (!b?.nonce || !b.wallet || !b.signature) return NextResponse.json({ error: "nonce, wallet and signature are required" }, { status: 400 });
  const row = db().prepare("SELECT tg_id, expires_at FROM wallet_nonces WHERE nonce = ?").get(b.nonce) as { tg_id: string; expires_at: number } | undefined;
  if (!row || row.expires_at < Date.now()) return NextResponse.json({ error: "Link expired. Send /link to the bot again." }, { status: 410 });
  let ok = false;
  try {
    const pk = new PublicKey(b.wallet);
    ok = nacl.sign.detached.verify(new TextEncoder().encode(linkMessage(b.nonce, b.wallet)), bs58.decode(b.signature), pk.toBytes());
  } catch {
    ok = false;
  }
  if (!ok) return NextResponse.json({ error: "Signature does not match this wallet." }, { status: 401 });
  db().prepare("UPDATE users SET wallet = ? WHERE tg_id = ?").run(b.wallet, row.tg_id);
  db().prepare("DELETE FROM wallet_nonces WHERE nonce = ?").run(b.nonce);
  return NextResponse.json({ ok: true, wallet: b.wallet });
}
