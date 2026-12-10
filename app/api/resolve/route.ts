import { NextResponse } from "next/server";
import { ResolveRequest, resolveRequest, ResolveError } from "@/src/agent/resolve-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = ResolveRequest.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  try {
    return NextResponse.json(await resolveRequest(parsed.data));
  } catch (e) {
    if (e instanceof ResolveError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Resolution failed. CoinGecko may be unreachable; try again." }, { status: 502 });
  }
}
