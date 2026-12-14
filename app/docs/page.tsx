import type { Metadata } from "next";
import type { ReactNode } from "react";
import CodeWindow from "../_components/bg/CodeWindow";
import { Container, Eyebrow } from "../_components/bg/ui";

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

const FIELDS: [string, ReactNode][] = [
  ["token", "Symbol or mint address. Ambiguous symbols return 400 with candidates."],
  [
    "kind",
    <>
      <C>above_at</C>, <C>below_at</C>, <C>touch_above</C>, <C>touch_below</C>, <C>pct_change_by</C>, <C>outperform</C>
    </>,
  ],
  ["threshold", "Decimal string, USD. Required for above/below/touch kinds."],
  ["pct", 'Decimal string, e.g. "10" or "-5". Required for pct_change_by.'],
  ["other_token", "Required for outperform."],
  ["start_utc", "ISO time. Required for pct_change_by, outperform and touch kinds."],
  ["deadline_utc", "ISO time, at least 3 minutes in the past (minute candles settle)."],
];

const TOC: [string, string][] = [
  ["Resolve a claim", "#resolve"],
  ["Fetch a verdict", "#fetch"],
  ["Pay with x402", "#x402"],
  ["MCP server", "#mcp"],
  ["Limits", "#limits"],
];

function C({ children }: { children: ReactNode }) {
  return <code className="rounded bg-white/[0.07] px-1 font-mono text-[0.88em] text-white/90">{children}</code>;
}

function Block({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line py-10 first:border-t-0 first:pt-0">
      <h2 className="text-[24px] font-medium leading-8 tracking-[-0.01em]">{title}</h2>
      <div className="mt-4 space-y-5 text-[15px] leading-7 text-white/75">{children}</div>
    </section>
  );
}

export default function Docs() {
  return (
    <Container>
      <Eyebrow>For developers and agents</Eyebrow>
      <h1 className="text-[clamp(2.2rem,5vw,3.5rem)] font-medium leading-[1.03] tracking-[-0.025em]">Resolution API and MCP</h1>
      <p className="mt-6 max-w-xl text-[17px] leading-7 text-white/80">
        The same rule-v1 engine the Telegram bot uses. Send a claim about a Solana token whose deadline has passed; get a verdict, every number, and every CoinGecko call behind it.
      </p>
      <div className="mt-14 lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <ul className="sticky top-24 space-y-1">
            {TOC.map(([t, h]) => (
              <li key={h}>
                <a href={h} className="block py-1.5 text-[14px] text-white/60 no-underline transition-colors duration-150 hover:text-white">
                  {t}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0 max-w-[820px]">
          <Block id="resolve" title="Resolve a claim">
            <p>
              <C>POST /api/resolve</C>
            </p>
            <dl className="divide-y divide-line border-y border-line">
              {FIELDS.map(([k, v]) => (
                <div key={k} className="gap-6 py-3 sm:grid sm:grid-cols-[140px_1fr]">
                  <dt className="font-mono text-[13px] leading-7 text-white">{k}</dt>
                  <dd className="text-[14.5px]">{v}</dd>
                </div>
              ))}
            </dl>
            <CodeWindow title="request" code={req} />
            <CodeWindow title="response" code={res} />
          </Block>
          <Block id="fetch" title="Fetch a verdict">
            <p>
              <C>GET /api/verdicts/:verdict_id</C> and <C>GET /api/challenges/:id</C>
            </p>
            <p>Fetch a stored API verdict, or the full record of a Telegram challenge: rules, rules hash, verdict, final, Solana transactions and the evidence log.</p>
          </Block>
          <Block id="x402" title="Paying per verdict with x402">
            <p>
              When x402 is on, <C>POST /api/resolve</C> without payment answers <C>402</C> with a <C>PAYMENT-REQUIRED</C> header (x402 v2, scheme <C>exact</C> on Solana). The client
              signs one USDC <C>TransferChecked</C> to Whistle, with the memo given in the requirements, and sends it back in <C>PAYMENT-SIGNATURE</C>. Whistle checks it, adds its own
              signature as fee payer (the client needs no SOL), settles it, then answers with the verdict and a <C>PAYMENT-RESPONSE</C> header.
            </p>
            <p>
              The memo is a hash of the request body, so a payment buys only the request it was made for, and a payment is never accepted twice. If the verdict fails after the payment
              settled, sending the same request again is free.
            </p>
            <p className="text-muted">Test networks only (devnet USDC) during the hackathon.</p>
          </Block>
          <Block id="mcp" title="MCP server">
            <p>
              Tools: <C>resolve</C>, <C>get_verdict</C>, <C>rules</C>. Runs over stdio.
            </p>
            <CodeWindow title="mcp.json" code={mcp} />
          </Block>
          <Block id="limits" title="What the API will not do">
            <p>
              It does not predict prices and it does not let a language model pick the winner. Pools for API calls are chosen with current liquidity data, so a verdict for a long-past
              deadline can differ from a challenge whose pools were locked at the time; the response says so in <C>caveat</C>.
            </p>
          </Block>
        </div>
      </div>
    </Container>
  );
}
