import type { Metadata } from "next";

export const metadata: Metadata = { title: "Resolution API and MCP" };

const req = `curl -X POST $WHISTLE_URL/api/resolve \\
  -H 'content-type: application/json' \\
  -d '{
    "token": "BONK",
    "kind": "above_at",
    "threshold": "0.00003",
    "deadline_utc": "2026-12-12T13:00:00Z"
  }'`;

const res = `{
  "verdict_id": "3f1c9a0b6d2e4a71",
  "outcome": "WIN_B",            // WIN_A = claim held, WIN_B = claim failed, NO_CONTEST
  "claim_held": false,
  "numbers": { "price_usd": "0.00002871", "spread_pct": "0.41", ... },
  "explanation": "The claim \\"BONK is above $0.00003 at the deadline\\" did not hold. ...",
  "terms_hash": "…", "verdict_hash": "…",
  "evidence": [ { "endpoint": "/onchain/networks/solana/pools/{pool}/ohlcv/minute", "sha256": "…", ... } ],
  "attribution": "Data by CoinGecko API (GeckoTerminal onchain pools)."
}`;

const mcp = `{
  "mcpServers": {
    "whistle": {
      "command": "npx",
      "args": ["tsx", "src/mcp/server.ts"],
      "cwd": "/path/to/Whistle",
      "env": { "COINGECKO_API_KEY": "<your key>" }
    }
  }
}`;

export default function Docs() {
  return (
    <div className="wrap narrow">
      <div className="page-head">
        <div className="eyebrow">For developers and agents</div>
        <h1 style={{ marginTop: 8 }}>Resolution API and MCP</h1>
        <p className="muted" style={{ marginTop: 10 }}>
          The same rule-v1 engine the Telegram bot uses. Send a claim about a Solana token whose deadline has passed; get a verdict, every number, and every CoinGecko call
          behind it.
        </p>
      </div>
      <div className="stack">
        <section className="sheet box">
          <h3>POST /api/resolve</h3>
          <dl className="kv">
            <dt>token</dt>
            <dd>Symbol or mint address. Ambiguous symbols return 400 with candidates.</dd>
            <dt>kind</dt>
            <dd>
              <code>above_at</code>, <code>below_at</code>, <code>touch_above</code>, <code>touch_below</code>, <code>pct_change_by</code>, <code>outperform</code>
            </dd>
            <dt>threshold</dt>
            <dd>Decimal string, USD. Required for above/below/touch kinds.</dd>
            <dt>pct</dt>
            <dd>Decimal string, e.g. &quot;10&quot; or &quot;-5&quot;. Required for pct_change_by.</dd>
            <dt>other_token</dt>
            <dd>Required for outperform.</dd>
            <dt>start_utc</dt>
            <dd>ISO time. Required for pct_change_by, outperform and touch kinds.</dd>
            <dt>deadline_utc</dt>
            <dd>ISO time, at least 3 minutes in the past (minute candles settle).</dd>
          </dl>
          <pre className="code" style={{ marginTop: 14 }}>{req}</pre>
          <pre className="code">{res}</pre>
        </section>
        <section className="sheet box">
          <h3>GET /api/verdicts/:verdict_id · GET /api/challenges/:id</h3>
          <p className="small" style={{ color: "var(--ink-2)" }}>
            Fetch a stored API verdict, or the full record of a Telegram challenge: rules, rules hash, verdict, final, Solana transactions and the evidence log.
          </p>
        </section>
        <section className="sheet box">
          <h3>Paying per verdict with x402</h3>
          <p className="small" style={{ color: "var(--ink-2)" }}>
            When x402 is on, <code>POST /api/resolve</code> without payment answers <code>402</code> with a <code>PAYMENT-REQUIRED</code> header (x402 v2, scheme{" "}
            <code>exact</code> on Solana). The client signs one USDC <code>TransferChecked</code> to Whistle, with the memo given in the requirements, and sends it back in{" "}
            <code>PAYMENT-SIGNATURE</code>. Whistle checks it, adds its own signature as fee payer (the client needs no SOL), settles it, then answers with the verdict and a{" "}
            <code>PAYMENT-RESPONSE</code> header. The memo is a hash of the request body, so a payment buys only the request it was made for, and a payment is never
            accepted twice. If the verdict fails after the payment settled, sending the same request again is free.
          </p>
          <p className="small muted" style={{ marginTop: 8 }}>Test networks only (devnet USDC) during the hackathon.</p>
        </section>
        <section className="sheet box">
          <h3>MCP server</h3>
          <p className="small" style={{ color: "var(--ink-2)" }}>
            Tools: <code>resolve</code>, <code>get_verdict</code>, <code>rules</code>. Runs over stdio.
          </p>
          <pre className="code" style={{ marginTop: 10 }}>{mcp}</pre>
        </section>
        <section className="sheet box">
          <h3>What the API will not do</h3>
          <p className="small" style={{ color: "var(--ink-2)" }}>
            It does not predict prices and it does not let a language model pick the winner. Pools for API calls are chosen with current liquidity data, so a verdict for a
            long-past deadline can differ from a challenge whose pools were locked at the time; the response says so in <code>caveat</code>.
          </p>
        </section>
      </div>
    </div>
  );
}
