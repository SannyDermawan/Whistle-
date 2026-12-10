import { NextResponse } from "next/server";
import { getStatus } from "@/src/web/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getStatus();
  const age = s.heartbeat ? (Date.now() - Date.parse(s.heartbeat)) / 1000 : null;
  return NextResponse.json({ ok: age !== null && age < 120, heartbeat_age_s: age, counts: s.counts, coingecko: s.cgMode, cluster: s.cluster });
}
