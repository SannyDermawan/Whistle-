/**
 * Scheduler pass for hosted deploys, where no process runs between requests.
 * An external scheduler (cron-job.org, every minute) calls GET /api/cron with `Authorization: Bearer $CRON_SECRET`.
 */
import { NextResponse } from "next/server";
import { runCycle } from "@/src/agent/cycle";
import { sharedBot } from "@/src/bot/instance";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ ok: false }, { status: 401 });
  const rep = await runCycle(sharedBot());
  return NextResponse.json({ ok: !rep.error, ...rep });
}
