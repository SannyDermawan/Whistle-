import Link from "next/link";
import evalResults from "@/eval/results.json";
import { recentChallenges } from "@/src/web/data";
import { getRules, CURRENT_RULE_VERSION } from "@/src/core/rules";
import { SplitWords } from "./_components/motion/SplitWords";
import { ChatReplay } from "./_components/motion/ChatReplay";
import { HowItWorks } from "./_components/motion/HowItWorks";
import { RulesPlayground } from "./_components/motion/RulesPlayground";
import { VerdictTabs } from "./_components/motion/VerdictTabs";
import { Reveal } from "./_components/motion/Reveal";
import { CountUp } from "./_components/motion/CountUp";

export const dynamic = "force-dynamic";

/** Real numbers from the last `npm run eval`, not marketing copy. */
function evalStats(): { hist: [number, number]; amb: [number, number]; man: [number, number] } | null {
  try {
    const r = evalResults as unknown as { historical: { agree: number; cases: number }; ambiguous: { exact: number; total: number }; manipulation?: unknown };
    const man = Array.isArray(r.manipulation) ? (r.manipulation as Array<{ ok: boolean }>) : [];
    return {
      hist: [r.historical.agree, r.historical.cases],
      amb: [r.ambiguous.exact, r.ambiguous.total],
      man: [man.filter((m) => m.ok).length, man.length],
    };
  } catch {
    return null;
  }
}

export default async function Home() {
  const r = getRules(CURRENT_RULE_VERSION);
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  const recent = await recentChallenges(12);
  const ev = evalStats();
  return (
    <>
      <div className="wrap">
        <section className="hero">
          <div>
            <div className="eyebrow fade-up" style={{ ["--d" as string]: "0ms" }}>AI referee · Telegram · CoinGecko data · Solana</div>
            <h1 style={{ marginTop: 14 }}>
              <SplitWords parts={["Settle the group chat ", <em key="e">argument</em>, " with a referee, not a screenshot."]} />
            </h1>
            <p className="lead fade-up" style={{ ["--d" as string]: "520ms" }}>
              Someone says &ldquo;BONK hits $0.00003 by Friday.&rdquo; Whistle asks what they mean, writes exact rules, locks them on Solana, and at the deadline
              settles it from onchain pool data. Everyone gets a proof page. When the data is not clean, it calls no contest.
            </p>
            <div className="ctas fade-up" style={{ ["--d" as string]: "640ms" }}>
              {bot ? (
                <a className="btn" href={`https://t.me/${bot}?startgroup=true`}>Add Whistle to a group <span className="arr">→</span></a>
              ) : (
                <a className="btn" href="#how">See how it works <span className="arr">↓</span></a>
              )}
              <Link className="btn ghost" href="/docs">Resolution API</Link>
            </div>
            <p className="small muted fade-up" style={{ marginTop: 14, ["--d" as string]: "760ms" }}>Free points only. Players never pay, and no money changes hands between them.</p>
          </div>
          <div className="fade-up" style={{ ["--d" as string]: "300ms" }}>
            <ChatReplay />
          </div>
        </section>
      </div>

      {ev && (
        <section className="stats-band">
          <Reveal kids className="wrap stats">
            <div>
              <div className="v"><CountUp value={ev.hist[0]} /><span>/{ev.hist[1]}</span></div>
              <p>past challenges settled the same way as CoinGecko&apos;s independent aggregated price</p>
            </div>
            <div>
              <div className="v"><CountUp value={ev.amb[0]} /><span>/{ev.amb[1]}</span></div>
              <p>ambiguous sentences where Whistle asked exactly the right questions</p>
            </div>
            <div>
              <div className="v"><CountUp value={ev.man[0]} /><span>/{ev.man[1]}</span></div>
              <p>manipulation cases caught: fake pools, thin pools, wild prints</p>
            </div>
            <div>
              <div className="v">0</div>
              <p>verdicts decided by the language model. Code decides; the AI only writes the sentence.</p>
            </div>
          </Reveal>
          <div className="wrap">
            <a href="https://github.com/SannyDermawan/Whistle-/blob/main/docs/EVAL.md" className="small muted" target="_blank" rel="noreferrer">How these were measured, including the disagreements <span className="arr">→</span></a>
          </div>
        </section>
      )}

      <section className="section" id="how">
        <div className="wrap">
          <Reveal>
            <div className="eyebrow">How it works</div>
            <h2 style={{ marginTop: 8 }}>Four steps, no judgement calls.</h2>
          </Reveal>
          <HowItWorks />
        </div>
      </section>

      <section className="section dark">
        <div className="wrap">
          <Reveal>
            <div className="eyebrow">Where the AI is allowed</div>
            <h2 style={{ marginTop: 8 }}>The model reads and writes. It never decides.</h2>
            <p className="intro">
              A language model is good at reading &ldquo;tembus Jumat malam&rdquo; and should not be trusted to pick a winner. So it only touches the two ends of the
              pipeline, and its sentence is checked against the evidence before anyone sees it.
            </p>
          </Reveal>
          <Reveal className="flow" threshold={0.3}>
            <div className="node ai"><span className="tag">AI</span><b>Read the sentence</b><small>token, time, mode → structured draft</small></div>
            <div className="edge" />
            <div className="node code"><span className="tag">Code</span><b>Validate &amp; lock</b><small>mint lookup, pools, rules hash</small></div>
            <div className="edge" />
            <div className="node code"><span className="tag">Code</span><b>Decide</b><small>rule {CURRENT_RULE_VERSION} on CoinGecko candles</small></div>
            <div className="edge" />
            <div className="node ai"><span className="tag">AI</span><b>Explain</b><small>one sentence from the computed numbers</small></div>
            <div className="edge" />
            <div className="node guard"><span className="tag">Guard</span><b>Number check</b><small>a number not in the evidence → template text</small></div>
          </Reveal>
        </div>
      </section>

      <section className="section" id="rules">
        <div className="wrap">
          <Reveal>
            <div className="eyebrow">Resolution rules {CURRENT_RULE_VERSION}</div>
            <h2 style={{ marginTop: 8 }}>Try to break the rulebook.</h2>
            <p className="intro">Move the pools apart, silence one, or add a wild trade. The verdict is computed by the same engine that settles real challenges.</p>
          </Reveal>
          <Reveal style={{ marginTop: 28 }}>
            <RulesPlayground />
          </Reveal>
          <Reveal kids as="ol" className="rulelist narrow" style={{ marginTop: 36 }}>
            <li><span><b>Price at a moment</b> = median of each pool&apos;s {r.window_min} one-minute closes before the deadline, then the median across up to {r.max_pools} pools.</span></li>
            <li><span><b>Pools are chosen at lock</b>: paired with SOL, USDC or USDT, at least ${r.min_liquidity_usd.toLocaleString("en-US")} liquidity, priced within {r.lock_price_sanity_pct}% of CoinGecko&apos;s aggregated price. Fake look-alike pools fail this test.</span></li>
            <li><span><b>No contest</b> when fewer than {r.min_valid_pools} pools are valid, pools disagree by more than {r.max_pool_spread_pct}%, a close is more than {r.spike_ratio}× the window median, or data is unavailable after {r.fetch_attempts} tries.</span></li>
            <li><span><b>Equal is not above.</b> A price exactly on the threshold does not count as above or below.</span></li>
            <li><span><b>Dispute</b> within {r.dispute_window_min} minutes checks a second CoinGecko path. More than {r.dispute_tolerance_pct}% apart turns the verdict into no contest. It is never flipped to the other side.</span></li>
          </Reveal>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="section">
          <div className="wrap narrow">
            <Reveal>
              <div className="eyebrow">Recent verdicts</div>
              <h2 style={{ marginTop: 8 }}>Every call has a proof page.</h2>
            </Reveal>
            <Reveal style={{ marginTop: 20 }}>
              <VerdictTabs rows={recent.map((c) => ({ id: c.id, token: c.token, claim: c.claim, outcome: c.outcome, status: c.status }))} />
            </Reveal>
          </div>
        </section>
      )}

      <section className="section">
        <div className="wrap">
          <Reveal>
            <div className="eyebrow">For communities and builders</div>
            <h2 style={{ marginTop: 8 }}>Free for players. Paid by the people who run things.</h2>
          </Reveal>
          <Reveal kids className="plans">
            <div>
              <h3>Groups</h3>
              <p className="muted">Challenges between members with free weekly points and a leaderboard. Pro adds custom rules, season boards and exports.</p>
              <div className="price">Free · Pro $9/mo</div>
            </div>
            <div className="feat">
              <h3>Community contests</h3>
              <p className="muted">A project runs a price-prediction contest; the prize sits in a Solana escrow and pays out only after a final verdict.</p>
              <div className="price">from $49 / contest</div>
            </div>
            <div>
              <h3>Resolution API &amp; MCP</h3>
              <p className="muted">Apps and agents ask Whistle to settle a price claim and get a verdict with evidence. Agents can pay per call with x402.</p>
              <div className="price">$0.02 / verdict</div>
            </div>
          </Reveal>
          <p style={{ marginTop: 18 }}>
            <span className="muted small">Planned pricing: billing is not live during the hackathon. </span>
            <Link href="/pricing">Details <span className="arr">→</span></Link>
          </p>
        </div>
      </section>
    </>
  );
}
