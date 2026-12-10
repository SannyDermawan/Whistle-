import { NextResponse } from "next/server";
import { ResolveRequest, resolveRequest, ResolveError } from "@/src/agent/resolve-api";
import { chain } from "@/src/agent/service";
import { logFailure } from "@/src/db";
import { b64json, markPaidVerdict, requestMemo, requirements, settlePayment, unb64json, unusedCredit, verifyPayment, x402Config, type PaymentPayload, type PaymentRequired, type SettleResponse } from "@/src/x402";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const raw = await req.text();
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const parsed = ResolveRequest.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });

  // x402: when enabled (test networks only), every verdict is paid for with one USDC transfer.
  const ch = chain();
  const cfg = x402Config(ch?.authority.publicKey ?? null);
  if (cfg && ch) {
    const memo = requestMemo(raw);
    // Upfront flow (scheme_exact_svm: long handlers settle first, before the blockhash expires).
    // If the verdict then fails, the payment stays as a credit for this exact request body.
    let receipt: SettleResponse | null = null;
    let signature = await unusedCredit(memo);
    if (!signature) {
      const reqs = requirements(cfg, memo, await ch.conn.getLatestBlockhash("confirmed").catch(() => undefined));
      const required = (error: string, extra: Record<string, string> = {}) => {
        const pr: PaymentRequired = {
          x402Version: 2,
          error,
          resource: { url: new URL(req.url).toString(), description: "One Whistle verdict with evidence (rule v1)", mimeType: "application/json", serviceName: "Whistle Resolution API" },
          accepts: [reqs],
        };
        return NextResponse.json(pr, { status: 402, headers: { "PAYMENT-REQUIRED": b64json(pr), ...extra } });
      };
      const sigHeader = req.headers.get("payment-signature");
      if (!sigHeader) return required("PAYMENT-SIGNATURE header is required");
      let payload: PaymentPayload;
      try {
        payload = unb64json<PaymentPayload>(sigHeader);
      } catch {
        return required("invalid_payload");
      }
      const v = verifyPayment(payload, reqs);
      if (!v.isValid) return required(v.invalidReason);
      receipt = await settlePayment(ch.conn, ch.authority, v, reqs);
      if (!receipt.success) return required(receipt.errorReason ?? "settlement_failed", { "PAYMENT-RESPONSE": b64json(receipt) });
      signature = receipt.transaction;
    }
    try {
      const out = await resolveRequest(parsed.data);
      await markPaidVerdict(signature, out.verdict_id);
      const headers: Record<string, string> = receipt ? { "PAYMENT-RESPONSE": b64json(receipt) } : {};
      return NextResponse.json({ ...out, payment: { transaction: signature, network: cfg.network, credit_used: !receipt } }, { headers });
    } catch (e) {
      if (!(e instanceof ResolveError)) logFailure("api.resolve", signature, e);
      const msg = e instanceof ResolveError ? e.message : "Resolution failed. CoinGecko may be unreachable.";
      return NextResponse.json({ error: `${msg} Your payment is kept as a credit: send the same request again, without paying.`, payment: { transaction: signature } }, { status: e instanceof ResolveError ? e.status : 502 });
    }
  }

  try {
    return NextResponse.json(await resolveRequest(parsed.data));
  } catch (e) {
    if (e instanceof ResolveError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Resolution failed. CoinGecko may be unreachable; try again." }, { status: 502 });
  }
}
