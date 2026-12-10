import { NextResponse } from "next/server";
import { getProof } from "@/src/web/data";
import { challengePda } from "@/src/solana/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await getProof(id);
  if (!m) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const r = m.row;
  return NextResponse.json({
    id: r.id,
    status: r.status,
    source_text: r.source_text,
    terms: m.terms,
    terms_hash: r.terms_hash,
    points: r.points,
    verdict: m.verdict,
    verdict_hash: r.verdict_hash,
    final: m.final,
    final_hash: r.final_hash,
    solana: { account: challengePda(r.id).toBase58(), lock_tx: r.lock_tx, decide_tx: r.decide_tx, final_tx: r.final_tx },
    evidence: m.evidence,
    attribution: "Data by CoinGecko API (GeckoTerminal onchain pools).",
  });
}
