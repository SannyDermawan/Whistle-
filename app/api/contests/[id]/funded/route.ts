import { NextResponse } from "next/server";
import { confirmFunding } from "@/src/agent/contest";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The page reports the signature; the server only trusts what it reads back from the chain. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = (await req.json().catch(() => ({}))) as { signature?: string };
  const sig = typeof b.signature === "string" && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(b.signature) ? b.signature : null;
  const r = await confirmFunding(id, sig);
  return NextResponse.json(r, { status: r.ok ? 200 : 409 });
}
