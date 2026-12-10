import Link from "next/link";
import { recentChallenges } from "@/src/web/data";
import { getRules, CURRENT_RULE_VERSION } from "@/src/core/rules";

export const dynamic = "force-dynamic";

function Chip({ outcome, status }: { outcome: string | null; status: string }) {
  if (!outcome) return <span className="chip live"><i />{status === "LOCKED" ? "Locked" : "Settling"}</span>;
  if (outcome === "NO_CONTEST") return <span className="chip nc"><i />No contest</span>;
  return <span className="chip win"><i />{outcome === "WIN_A" ? "Claim held" : "Claim failed"}</span>;
}

export default function Home() {
  const r = getRules(CURRENT_RULE_VERSION);
  const bot = process.env.TELEGRAM_BOT_USERNAME;
  const recent = recentChallenges(6);
  return (
    <>
      <div className="wrap">
        <section className="hero">
          <div>
            <div className="eyebrow">AI referee · Telegram · CoinGecko data · Solana</div>
            <h1 style={{ marginTop: 14 }}>
              Settle the group chat <em>argument</em> with a referee, not a screenshot.
            </h1>
            <p className="lead">
              Someone says &ldquo;BONK hits $0.00003 by Friday.&rdquo; Whistle asks what they mean, writes exact rules, locks them on Solana, and at the deadline
              settles it from onchain pool data. Everyone gets a proof page. When the data is not clean, it calls no contest.
            </p>
            <div className="ctas">
              {bot ? (
                <a className="btn" href={`https://t.me/${bot}?startgroup=true`}>Add Whistle to a group</a>
              ) : (
                <a className="btn" href="#how">See how it works</a>
              )}
              <Link className="btn ghost" href="/docs">Resolution API</Link>
            </div>
            <p className="small muted" style={{ marginTop: 14 }}>Free points only. Players never pay, and no money changes hands between them.</p>
          </div>

          <div className="tg" aria-label="Example Telegram conversation">
            <div className="msg me">
              <div className="who">Andi</div>
              /whistle BONK tembus 0,00003 Jumat malam
            </div>
            <div className="msg bot">
              <div className="who">Whistle</div>
              &ldquo;Tembus&rdquo; artinya:
              <div className="kb">
                <span className="w">Tepat saat deadline</span>
                <span className="w">Kapan saja sebelum deadline</span>
              </div>
            </div>
            <div className="msg bot">
              <div className="who">Whistle</div>
              <b>Rules card</b> <span className="card-b">#k3f9a2</span>
              <br />
              Claim (@andi): BONK is above $0.00003 at the deadline
              <br />
              Deadline: Fri 12 Dec 20:00 WIB · 13:00 UTC
              <br />
              Settled by: median of 1-minute closes over 5 min, 3 Solana pools
              <div className="kb">
                <span>10 pts</span>
                <span>25 pts</span>
                <span>50 pts</span>
                <span className="w">Take the other side</span>
              </div>
            </div>
            <div className="msg bot">
              <div className="who">Whistle</div>
              <b>@budi wins.</b> Price at the deadline $0.00002871 (median of 3 pools), threshold $0.00003. Pools agreed within 0.41%.
              <div className="kb">
                <span>Dispute</span>
                <span className="w" style={{ gridColumn: "2 / -1" }}>Proof page ↗</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section className="section" id="how">
        <div className="wrap">
          <div className="eyebrow">How it works</div>
          <h2 style={{ marginTop: 8 }}>Three steps, no judgement calls.</h2>
          <div className="steps3">
            <div>
              <div className="num">01 · Clarify</div>
              <h3>Loose sentence in, exact rules out.</h3>
              <p>Which token (by mint, not ticker), which time zone, at the deadline or any time before. At most three questions with buttons, in English or Bahasa Indonesia.</p>
            </div>
            <div>
              <div className="num">02 · Lock</div>
              <h3>Rules hashed onto Solana.</h3>
              <p>When someone takes the other side, the pools are fixed and the SHA-256 of the rules goes into a program account. Nobody can edit them after.</p>
            </div>
            <div>
              <div className="num">03 · Settle</div>
              <h3>Computed, then explained.</h3>
              <p>Code computes the verdict from CoinGecko minute candles. The AI only writes the sentence, and any number it invents is rejected. One dispute per verdict.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="section" id="rules">
        <div className="wrap narrow">
          <div className="eyebrow">Resolution rules {CURRENT_RULE_VERSION}</div>
          <h2 style={{ marginTop: 8 }}>The referee follows a rulebook anyone can read.</h2>
          <ol className="rulelist">
            <li><span><b>Price at a moment</b> = median of each pool&apos;s {r.window_min} one-minute closes before the deadline, then the median across up to {r.max_pools} pools.</span></li>
            <li><span><b>Pools are chosen at lock</b>: paired with SOL, USDC or USDT, at least ${r.min_liquidity_usd.toLocaleString("en-US")} liquidity, priced within {r.lock_price_sanity_pct}% of CoinGecko&apos;s aggregated price. Fake look-alike pools fail this test.</span></li>
            <li><span><b>No contest</b> when fewer than {r.min_valid_pools} pools are valid, pools disagree by more than {r.max_pool_spread_pct}%, a close is more than {r.spike_ratio}× the window median, or data is unavailable after {r.fetch_attempts} tries.</span></li>
            <li><span><b>Equal is not above.</b> A price exactly on the threshold does not count as above or below.</span></li>
            <li><span><b>Dispute</b> within {r.dispute_window_min} minutes checks a second CoinGecko path. More than {r.dispute_tolerance_pct}% apart turns the verdict into no contest. It is never flipped to the other side.</span></li>
          </ol>
        </div>
      </section>

      {recent.length > 0 && (
        <section className="section">
          <div className="wrap narrow">
            <div className="eyebrow">Recent verdicts</div>
            <h2 style={{ marginTop: 8 }}>Every call has a proof page.</h2>
            <div className="sheet" style={{ marginTop: 20 }}>
              {recent.map((c) => (
                <Link key={c.id} href={`/c/${c.id}`} className="list-row">
                  <span className="c">
                    <span className="mono muted">{c.token}</span> {c.claim}
                  </span>
                  <Chip outcome={c.outcome} status={c.status} />
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="section">
        <div className="wrap">
          <div className="eyebrow">For communities and builders</div>
          <h2 style={{ marginTop: 8 }}>Free for players. Paid by the people who run things.</h2>
          <div className="plans">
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
              <p className="muted">Apps and agents ask Whistle to settle a price claim and get a verdict with evidence.</p>
              <div className="price">$0.02 / verdict</div>
            </div>
          </div>
          <p style={{ marginTop: 18 }}>
            <span className="muted small">Planned pricing: billing is not live during the hackathon. </span><Link href="/pricing">Details →</Link>
          </p>
        </div>
      </section>
    </>
  );
}
