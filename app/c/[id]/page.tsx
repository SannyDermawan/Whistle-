import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProof, type ProofModel } from "@/src/web/data";
import { getRules } from "@/src/core/rules";
import { claimText, type Terms } from "@/src/core/terms";
import { fmtUsd, fmtPct, tidyNumbers } from "@/src/core/explain";
import { fmtLocal } from "@/src/agent/time";
import { explorerTx, explorerAddress, challengePda, cluster } from "@/src/solana/client";
import { PriceChart } from "../../_components/PriceChart";
import { phaseOf, timeline, who, varSteps, type PhaseInfo, type TimelineItem } from "../../_components/proof/model";
import { Clock, DisputeBar, LocalTime } from "../../_components/proof/live";
import { VarReview } from "../../_components/proof/VarReview";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = await getProof(id);
  if (!m?.terms) return { title: "Challenge" };
  return { title: claimText(m.terms), description: `Whistle proof page for challenge ${id}: rules, verdict and every CoinGecko call.` };
}

const utc = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

function Pill({ p }: { p: PhaseInfo }) {
  return (
    <span className={`pill ${p.tone}`}>
      {p.tone === "live" ? <span className="dot" aria-hidden /> : p.tone === "neutral" ? null : <span className="rcard" aria-hidden />}
      {p.pill}
    </span>
  );
}

function Scorebug({ m, p }: { m: ProofModel; p: PhaseInfo }) {
  const t = m.terms;
  return (
    <div className={`scorebug ${p.phase}`}>
      <div className="wrap sb-in">
        <Pill p={p} />
        <div className="sb-match">
          {t && <b>{t.token.symbol}</b>}
          <span className="sb-claim">{t ? claimText(t) : m.row.source_text}</span>
        </div>
        <div className="sb-clock">
          {p.clock ? (
            <>
              <span className="sb-l">{p.clock.label}</span>
              <Clock to={p.clock.to} done="now" />
            </>
          ) : p.phase === "full-time" || p.phase === "no-contest" ? (
            <span className="mono sb-ft">FT</span>
          ) : (
            <span className="sb-l">{p.clockText}</span>
          )}
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className={`stat ${tone ?? ""}`}>
      <span className="label">{label}</span>
      <span className="stat-v mono">{value}</span>
      {sub && <span className="stat-s mono">{sub}</span>}
    </div>
  );
}

function Result({ m, p }: { m: ProofModel; p: PhaseInfo }) {
  const { row, terms: t, verdict, final } = m;
  const v = verdict?.verdict;
  const rules = getRules(t?.rule_version ?? "v1");
  const outcome = final?.outcome ?? v?.outcome ?? null;
  const winner = outcome === "WIN_A" ? who(m, row.challenger_id, "Side A") : outcome === "WIN_B" ? who(m, row.opponent_id, "Side B") : null;
  const isFinal = !!final;
  const thr = t?.threshold ? Number(t.threshold) : undefined;
  const end = v?.end?.p;
  const delta = thr !== undefined && end !== undefined ? ((end - thr) / thr) * 100 : undefined;

  let kicker = "Verdict";
  let head: React.ReactNode = "Pending";
  let body: React.ReactNode = null;
  if (p.phase === "dead") {
    kicker = "Red card";
    head = p.pill;
    body = row.status === "REJECTED" ? row.last_error : row.status === "EXPIRED" ? "Nobody took the other side before the deadline. No points were used." : "Cancelled before kick-off.";
  } else if (outcome) {
    kicker = isFinal ? "Full time" : "Verdict · VAR window open";
    head = outcome === "NO_CONTEST" ? "No contest" : `${winner} wins`;
    // Display only: Geist has no glyph for U+202F (narrow no-break space) that models sometimes emit.
    const said = verdict?.explanation_source === "llm" && verdict.llm_text ? verdict.llm_text : verdict?.text;
    body = said && tidyNumbers(said).replace(/\u202F/g, "\u00A0");
  } else if (t) {
    kicker = p.phase === "open" ? "Waiting for kick-off" : p.phase === "live" ? "Live" : "Settling";
    head = p.phase === "open" ? "Open for the other side" : p.phase === "live" ? "In play" : "Reading the pools";
    body = (
      <>
        Whistle settles this on its own {rules.settle_delay_min} minutes after the deadline (<LocalTime iso={t.deadline_utc} />), once the minute candles are final.
      </>
    );
  } else {
    kicker = "Drafting";
    head = "Rules not set yet";
    body = "Whistle is still asking the group the questions it needs.";
  }
  const tone = p.tone === "win" ? "win" : p.tone === "red" ? "red" : p.tone === "wait" ? "wait" : "";
  return (
    <section className={`card result ${tone}${isFinal ? " final" : ""}`} aria-label="Verdict">
      <div className="result-top">
        <span className="label">{kicker}</span>
        {outcome && outcome !== "NO_CONTEST" && (
          <span className="result-win">
            {outcome === "WIN_A" ? "Claim held" : "Claim failed"} <span className="mono muted">· {row.points} pts each side</span>
          </span>
        )}
      </div>
      <h2 className="result-h">{head}</h2>
      {t && (thr !== undefined || v?.start) && (
        <div className="stats">
          {thr !== undefined ? (
            <Stat label={t.kind.startsWith("below") || t.kind === "touch_below" ? "Must stay below" : "Price to beat"} value={fmtUsd(thr)} />
          ) : (
            <Stat label="Price at start" value={v?.start?.p !== undefined ? fmtUsd(v.start.p) : "—"} />
          )}
          <Stat
            label="Price at deadline"
            value={end !== undefined ? fmtUsd(end) : <span className="muted">pending</span>}
            sub={delta !== undefined ? `${delta >= 0 ? "+" : ""}${delta.toFixed(2)}% vs line` : v?.end ? `median of ${v.end.valid_pools} pools` : `median of up to ${rules.max_pools} pools`}
            tone={end === undefined ? "" : outcome === "NO_CONTEST" ? "red" : delta === undefined ? "" : delta >= 0 ? "up" : "down"}
          />
        </div>
      )}
      {body && <p className="result-p">{body}</p>}
      {final?.dispute && <p className="notice" style={{ marginTop: 14 }}>VAR: {final.text}</p>}
      {v && (
        <div className="rows">
          {v.end?.spread_pct !== undefined && (
            <div className="row"><span>Pool spread</span><span className="mono">{fmtPct(v.end.spread_pct)} <span className="muted">/ max {rules.max_pool_spread_pct}%</span></span></div>
          )}
          {v.end && <div className="row"><span>Valid pools</span><span className="mono">{v.end.valid_pools} of {v.end.pools.length}</span></div>}
          {Object.entries(v.numbers)
            .filter(([k]) => /change|gain/.test(k))
            .slice(0, 4)
            .map(([k, val]) => (
              <div className="row" key={k}><span>{k.replace(/_/g, " ")}</span><span className="mono">{String(val)}</span></div>
            ))}
          {v.no_contest && <div className="row"><span>No-contest reason</span><span>{v.no_contest.detail ?? v.no_contest.code}</span></div>}
          <div className="row"><span>Verdict hash</span><span className="hash">{row.verdict_hash}</span></div>
          {row.final_hash && <div className="row"><span>Final hash</span><span className="hash">{row.final_hash}</span></div>}
        </div>
      )}
    </section>
  );
}

function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="tl" aria-label="Status">
      {items.map((s, i) => (
        <li key={i} className={s.state}>
          <span className="tl-node" aria-hidden />
          <div className="tl-c">
            <div className="tl-l">
              {s.label}
              <span className="sr-only">
                {" "}
                ({s.state === "done" ? "done" : s.state === "now" ? "in progress" : s.state === "bad" ? "stopped" : "not yet"})
              </span>
            </div>
            {s.countdownTo ? (
              <div className="tl-s">
                in <Clock to={s.countdownTo} /> · <LocalTime iso={s.countdownTo} />
              </div>
            ) : s.at && s.state !== "todo" ? (
              <div className="tl-s mono">{utc(s.at)}</div>
            ) : null}
            {s.dispute && <DisputeBar to={s.dispute.to} minutes={s.dispute.minutes} />}
            {s.note && <div className="tl-s">{s.note}</div>}
            {s.tx && (
              <a className="tl-tx" href={s.tx.href} target="_blank" rel="noreferrer">
                {s.tx.label} <span aria-hidden>↗</span>
              </a>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function Rules({ m, t }: { m: ProofModel; t: Terms }) {
  const rules = getRules(t.rule_version);
  const { row } = m;
  return (
    <section className="card" aria-label="Rules">
      <div className="card-h">
        <h3>Rules</h3>
        <span className="tag">rule {t.rule_version}</span>
      </div>
      <div className="card-b">
        <p className="rules-claim">{claimText(t)}</p>
        <dl className="kv">
          <dt>Side A (claim)</dt>
          <dd>{who(m, row.challenger_id, "challenger")}</dd>
          <dt>Side B</dt>
          <dd>{row.opponent_id ? who(m, row.opponent_id, "opponent") : <span className="muted">open</span>}</dd>
          <dt>Deadline</dt>
          <dd>
            {fmtLocal(t.deadline_utc, t.tz_display)}
            <div className="hash">{utc(t.deadline_utc)}</div>
          </dd>
          {t.start_utc && (
            <>
              <dt>Measured from</dt>
              <dd className="mono">{utc(t.start_utc)}</dd>
            </>
          )}
          <dt>Token</dt>
          <dd>
            {t.token.name} ({t.token.symbol})
            <a className="hash" style={{ display: "block" }} href={explorerAddress(t.token.mint)} target="_blank" rel="noreferrer">
              {t.token.mint}
            </a>
          </dd>
          {t.other_token && (
            <>
              <dt>Versus</dt>
              <dd>
                {t.other_token.name}
                <span className="hash" style={{ display: "block" }}>{t.other_token.mint}</span>
              </dd>
            </>
          )}
          <dt>A tie counts as</dt>
          <dd>not above, not below (strict)</dd>
          <dt>Points</dt>
          <dd>{row.points} each side · free points, no cash value</dd>
          <dt>Rules hash</dt>
          <dd className="hash">{row.terms_hash ?? "not locked yet"}</dd>
        </dl>
      </div>
      <div className="card-b src">
        <h4>Resolution source</h4>
        <p>
          CoinGecko onchain minute candles from up to {rules.max_pools} Solana pools fixed at lock. Each pool&apos;s price is the median of its {rules.window_min} closes before the deadline; the result is the median across pools.
          <code>/onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/minute</code>
        </p>
        <ul className="nc-list">
          <li>
            <span className="rcard sm" aria-hidden /> No contest if fewer than {rules.min_valid_pools} pools are valid, pools disagree by more than {rules.max_pool_spread_pct}%, a close is {rules.spike_ratio}× off the median, or data is missing after {rules.fetch_attempts} tries.
          </li>
          <li>
            <span className="rcard sm wait" aria-hidden /> VAR: the losing side can dispute within {rules.dispute_window_min} min. A second path (CoinGecko aggregated price) more than {rules.dispute_tolerance_pct}% away turns the call into no contest. It is never flipped.
          </li>
        </ul>
        {t.pools.length > 0 && (
          <div className="scroll-x" style={{ marginTop: 14 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>Pool at lock</th>
                  <th>DEX</th>
                  <th className="num">Liquidity</th>
                </tr>
              </thead>
              <tbody>
                {t.pools.map((p) => (
                  <tr key={p.address}>
                    <td>
                      <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">
                        {p.name}
                      </a>
                    </td>
                    <td className="dim">{p.dex}</td>
                    <td className="num mono">${Math.round(p.liquidity_usd_at_lock).toLocaleString("en-US")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="attrib">
          Price data by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            CoinGecko API
          </a>{" "}
          · pools on{" "}
          <a href="https://www.geckoterminal.com" target="_blank" rel="noreferrer">
            GeckoTerminal
          </a>
        </p>
      </div>
    </section>
  );
}

function Chain({ m }: { m: ProofModel }) {
  const { row } = m;
  const pda = challengePda(row.id).toBase58();
  const line = (label: string, sig: string | null, pending: boolean) => (
    <div className="chain-row">
      <span className={`chain-dot ${sig ? "ok" : pending ? "wait" : ""}`} aria-hidden />
      <span className="chain-l">{label}</span>
      {sig ? (
        <a className="hash" href={explorerTx(sig)} target="_blank" rel="noreferrer">
          {sig.slice(0, 8)}…{sig.slice(-6)} ↗
        </a>
      ) : (
        <span className="muted small">{pending ? "pending, retried every minute" : "—"}</span>
      )}
    </div>
  );
  return (
    <section className="card" aria-label="On Solana">
      <div className="card-h">
        <h3>On Solana</h3>
        <span className="tag">{cluster()}</span>
      </div>
      <div className="card-b">
        {line("Rules locked", row.lock_tx, !!row.terms_hash)}
        {line("Verdict committed", row.decide_tx, !!row.verdict_hash)}
        {line("Final committed", row.final_tx, !!row.final_hash)}
        <div className="chain-acc">
          <span className="label">Challenge account</span>
          <a className="hash" href={explorerAddress(pda)} target="_blank" rel="noreferrer">
            {pda}
          </a>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>
          The program refuses a verdict before the deadline, a second verdict, and a final that flips A to B. Hashes are SHA-256 of canonical JSON, so anyone can recompute them from this page.
        </p>
      </div>
    </section>
  );
}

function Pools({ m }: { m: ProofModel }) {
  const v = m.verdict?.verdict;
  if (!v?.end) return null;
  return (
    <section className="card" aria-label="Per-pool readings">
      <div className="card-h">
        <h3>Per-pool readings in the window</h3>
        <span className="mono muted small">oldest → newest</span>
      </div>
      <div className="card-b pools">
        {v.end.pools.map((p) => (
          <div key={p.pool} className={`pool${p.valid ? "" : " off"}`}>
            <div className="pool-h">
              <span className="pool-n">{p.name}</span>
              <span className="mono pool-m">{p.p_pool !== undefined ? fmtUsd(p.p_pool) : "—"}</span>
            </div>
            <div className="pool-slots">
              {p.slots.map((s, i) => (
                <span key={i} className={`slot mono${s.carried ? " carried" : ""}`} title={new Date(s.t * 1000).toISOString()}>
                  {fmtUsd(s.close)}
                </span>
              ))}
            </div>
            {!p.valid && <div className="pool-why">excluded: {p.invalid_reason?.replace(/_/g, " ")}</div>}
            {p.spike && <div className="pool-why">spike {p.spike.ratio.toFixed(1)}× the window median</div>}
          </div>
        ))}
        <p className="small muted">Dimmed values: no trade that minute, last close carried forward.</p>
      </div>
    </section>
  );
}

export default async function ProofPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await getProof(id);
  if (!m) notFound();
  const { row, terms: t, verdict } = m;
  const v = verdict?.verdict;
  const rules = getRules(t?.rule_version ?? "v1");
  const p = phaseOf(m);
  const items = timeline(m);
  const steps = varSteps(m);
  const fetches = steps.filter((s) => s.kind === "fetch").length;
  const D = t ? Math.floor(Date.parse(t.deadline_utc) / 60000) * 60 : 0;

  return (
    <div className={`proof ph-${p.phase}`}>
      <Scorebug m={m} p={p} />
      <div className="wrap proof-wrap">
        <header className="proof-head">
          <div className="crumbs mono">
            <span>Challenge {row.id}</span>
            {m.groupTitle && <span>{m.groupTitle}</span>}
            <span>rule {t?.rule_version ?? "v1"}</span>
          </div>
          <h1>{t ? claimText(t) : row.source_text}</h1>
          <p className="proof-sub">
            <span>{who(m, row.challenger_id, "Side A")}</span> claims it.{" "}
            {row.opponent_id ? (
              <>
                <span>{who(m, row.opponent_id, "Side B")}</span> took the other side.
              </>
            ) : (
              "Nobody has taken the other side yet."
            )}{" "}
            <span className="muted">Original message: “{row.source_text}”</span>
          </p>
        </header>

        <div className="proof-grid">
          <div className="stack proof-main">
            <Result m={m} p={p} />
            <section className="card m-only" aria-label="Status timeline">
              <div className="card-h">
                <h3>Match timeline</h3>
              </div>
              <div className="card-b">
                <Timeline items={items} />
              </div>
            </section>
            {t && (
              <section className="card chart-card" aria-label="Price chart">
                <div className="card-h">
                  <h3>Last hour before the deadline</h3>
                  <span className="mono muted small">{rules.window_min}-min settle window</span>
                </div>
                <div className="card-b">
                  {m.chart.length > 0 ? (
                    <PriceChart
                      series={m.chart.map((c) => ({ ...c, name: `${c.name} · ${t.pools.find((p) => p.address === c.pool)?.dex ?? "pool"}` }))}
                      deadline={D}
                      windowMin={rules.window_min}
                      threshold={t.threshold ? Number(t.threshold) : undefined}
                      final={v?.end?.p}
                      tone={p.tone === "red" ? "red" : p.tone === "wait" ? "wait" : "win"}
                    />
                  ) : (
                    <div className="chart-empty">
                      <span className="muted small">The chart appears after the deadline, from the same minute candles the verdict uses.</span>
                    </div>
                  )}
                </div>
              </section>
            )}
            <VarReview steps={steps} fetches={fetches} />
            <Pools m={m} />
          </div>
          <aside className="stack proof-rail">
            <section className="card d-only" aria-label="Status timeline">
              <div className="card-h">
                <h3>Match timeline</h3>
              </div>
              <div className="card-b">
                <Timeline items={items} />
              </div>
            </section>
            {t && <Rules m={m} t={t} />}
            <Chain m={m} />
          </aside>
        </div>
      </div>
    </div>
  );
}
