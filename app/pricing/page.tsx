import type { Metadata } from "next";

export const metadata: Metadata = { title: "Pricing" };

export default function Pricing() {
  return (
    <div className="wrap">
      <div className="page-head">
        <div className="eyebrow">Business model</div>
        <h1 style={{ marginTop: 8 }}>Players never pay. Organizers and builders do.</h1>
        <p className="muted" style={{ marginTop: 10, maxWidth: 640 }}>
          Whistle is free inside a group. Revenue comes from three places that already spend money on trust: community contests with real prizes, apps and agents that need
          a neutral verdict, and groups that want more than the basics.
        </p>
        <p className="notice" style={{ marginTop: 16, maxWidth: 640 }}>Planned pricing. Billing is not live during the hackathon; everything below is free to try.</p>
      </div>
      <div className="plans" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        <div>
          <h3>Group</h3>
          <div className="price">Free</div>
          <ul>
            <li>Unlimited challenges between members</li>
            <li>100 free points per member per week</li>
            <li>Leaderboard, proof pages, one dispute per verdict</li>
          </ul>
        </div>
        <div>
          <h3>Group Pro</h3>
          <div className="price">$9 / month</div>
          <ul>
            <li>Seasons and season leaderboards</li>
            <li>Admin-set point budgets and challenge templates</li>
            <li>CSV export, custom time zone and language</li>
          </ul>
        </div>
        <div className="feat">
          <h3>Community contest</h3>
          <div className="price">$49 / contest</div>
          <ul>
            <li>Members guess a price; entry is free</li>
            <li>Organizer funds the prize into a Solana escrow</li>
            <li>Escrow pays only after a final verdict; no-contest refunds the organizer</li>
          </ul>
        </div>
        <div>
          <h3>Resolution API &amp; MCP</h3>
          <div className="price">$0.02 / verdict</div>
          <ul>
            <li><code>POST /api/resolve</code> and an MCP server for agents</li>
            <li>Verdict + every number + every CoinGecko call</li>
            <li>First 500 verdicts a month free</li>
            <li>Agents pay per call with x402 (USDC on Solana), no account needed</li>
          </ul>
        </div>
      </div>
      <section className="section" style={{ marginTop: 56 }}>
        <div className="narrow">
          <h2 style={{ fontSize: 26 }}>Why this holds up</h2>
          <ol className="rulelist">
            <li><span><b>Cost per verdict is small and known.</b> One verdict is about 4 to 8 CoinGecko calls and at most one short LLM call for the sentence, capped by a daily budget.</span></li>
            <li><span><b>Contests already happen</b> in token communities, settled by hand from screenshots. An escrow that only releases on a published verdict removes the &ldquo;trust the admin&rdquo; step.</span></li>
            <li><span><b>Agents need referees too.</b> Prediction bots and agent-to-agent agreements need a neutral party that shows its work.</span></li>
          </ol>
        </div>
      </section>
    </div>
  );
}
