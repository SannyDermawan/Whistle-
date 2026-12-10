import { NextResponse } from "next/server";
import { getApiVerdict } from "@/src/agent/resolve-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await getApiVerdict(id);
  return v ? NextResponse.json(v) : NextResponse.json({ error: "Not found" }, { status: 404 });
}
