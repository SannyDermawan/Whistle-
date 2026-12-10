import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProof, type ProofModel } from "@/src/web/data";
import { getRules } from "@/src/core/rules";
import { claimText } from "@/src/core/terms";
import { fmtUsd, fmtPct } from "@/src/core/explain";
import { fmtLocal } from "@/src/agent/time";
import { explorerTx, explorerAddress, challengePda, cluster } from "@/src/solana/client";
import { Countdown, LocalTime, DisputeRing } from "../../_components/Countdown";
import { PriceChart } from "../../_components/PriceChart";
import { EvidenceLog } from "../../_components/EvidenceLog";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const m = await getProof(id);
  if (!m?.terms) return { title: "Challenge" };
  return { title: claimText(m.terms), description: `Whistle proof page for challenge ${id}` };
}

type StepState = "done" | "now" | "todo" | "bad";

function stages(m: ProofModel): Array<{ l: string; s: React.ReactNode; st: StepState }> {
  const { row, terms: t } = m;
  const S = row.status;
  const order = ["CLARIFY", "OPEN", "LOCKED", "RESOLVING", "DECIDED", "DISPUTED", "FINAL"];
  const idx = order.indexOf(S);
  const dead = S === "CANCELLED" || S === "EXPIRED" || S === "REJECTED";
  const passed = (i: number) => idx >= i;
  const dl = t?.deadline_utc;
  return [
    { l: "Drafted", s: row.created_at.slice(0, 16).replace("T", " "), st: dead && !t ? "bad" : passed(1) ? "done" : "now" },
    { l: "Open", s: S === "OPEN" ? "waiting for the other side" : dead ? S.toLowerCase() : "taken", st: dead ? "bad" : passed(2) ? "done" : idx === 1 ? "now" : "todo" },
    { l: "Locked", s: row.locked_at ? row.locked_at.slice(0, 16).replace("T", " ") : "—", st: passed(2) ? "done" : "todo" },
    {
      l: "Deadline",
      s: dl ? passed(3) || Date.parse(dl) < Date.now() ? dl.slice(0, 16).replace("T", " ") : <Countdown to={dl} /> : "—",
      st: passed(4) ? "done" : idx === 2 || idx === 3 ? "now" : "todo",
    },
    {
      l: "Dispute window",
      s: m.disputeEndsAt ? (S === "DECIDED" ? <DisputeRing to={m.disputeEndsAt} minutes={getRules(t?.rule_version ?? "v1").dispute_window_min} /> : S === "DISPUTED" ? "second path running" : "closed") : `${getRules(t?.rule_version ?? "v1").dispute_window_min} min after verdict`,
      st: S === "DECIDED" || S === "DISPUTED" ? "now" : passed(6) ? "done" : "todo",
    },
    { l: "Final", s: row.final_at ? row.final_at.slice(0, 16).replace("T", " ") : "—", st: S === "FINAL" ? "done" : "todo" },
  ];
}

function who(m: ProofModel, id: string | null, fallback: string) {
  if (!id) return fallback;
  const u = m.usernames[id];
  return u ? "@" + u : fallback;
}

function OutcomeChip({ outcome, live }: { outcome?: string | null; live?: boolean }) {
  if (live) return <span className="chip live"><i />Live</span>;
  if (!outcome) return null;
  if (outcome === "NO_CONTEST") return <span className="chip nc"><i />No contest</span>;
  return <span className="chip win"><i />{outcome === "WIN_A" ? "Side A wins" : "Side B wins"}</span>;
}

export default async function ProofPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await getProof(id);
  if (!m) notFound();
  const { row, terms: t, verdict, final } = m;
  const v = verdict?.verdict;
  const rules = getRules(t?.rule_version ?? "v1");
  const outcome = final?.outcome ?? v?.outcome ?? null;
  const live = !outcome && ["OPEN", "LOCKED", "RESOLVING"].includes(row.status);
  const D = t ? Math.floor(Date.parse(t.deadline_utc) / 60000) * 60 : 0;
  const winner = outcome === "WIN_A" ? who(m, row.challenger_id, "Side A") : outcome === "WIN_B" ? who(m, row.opponent_id, "Side B") : null;

  return (
    <div className="wrap" style={{ paddingTop: 28 }}>
      <div className="eyebrow">
        Challenge {row.id}
        {m.groupTitle ? ` · ${m.groupTitle}` : ""} · rule {t?.rule_version ?? "v1"}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12, margin: "8px 0 20px" }}>
        <h1 style={{ fontSize: "clamp(26px, 4vw, 38px)", maxWidth: 820 }}>{t ? claimText(t) : row.source_text}</h1>
        <OutcomeChip outcome={outcome} live={live} />
      </div>

      <div className="stepper" aria-label="Status">
        {stages(m).map((s, i) => (
          <div key={i} className={`step ${s.st}`}>
            <div className="n">{String(i + 1).padStart(2, "0")}</div>
            <div className="l">{s.l}</div>
            <div className="s">{s.s}</div>
          </div>
        ))}
      </div>

      <div className="grid2" style={{ marginTop: 16, alignItems: "start" }}>
        <div className="stack">
          {/* Verdict receipt */}
          {v && t ? (
            <section className={`sheet receipt${final ? " is-final" : ""}`} aria-label="Verdict">
              {final && <span className={`ref-card ${outcome === "NO_CONTEST" ? "nc" : ""}`} aria-hidden><span>FINAL</span></span>}
              <div className="eyebrow">{final ? "Final verdict" : "Verdict · dispute window open"}</div>
              <div className="big" style={{ marginTop: 6 }}>
                {outcome === "NO_CONTEST" ? "No contest" : `${winner} wins`}
              </div>
              <p style={{ marginTop: 10, color: "var(--ink-2)", whiteSpace: "pre-line" }}>
                {verdict.explanation_source === "llm" && verdict.llm_text ? verdict.llm_text : verdict.text}
              </p>
              {final?.dispute && <p className="notice" style={{ marginTop: 12 }}>Dispute: {final.text}</p>}
              <div className="rows">
                {v.end?.p !== undefined && (
                  <div className="row"><span>Price at deadline</span><span>{fmtUsd(v.end.p)}</span></div>
                )}
                {t.threshold && <div className="row"><span>Threshold</span><span>${t.threshold}</span></div>}
                {v.start?.p !== undefined && <div className="row"><span>Price at start</span><span>{fmtUsd(v.start.p)}</span></div>}
                {v.end?.spread_pct !== undefined && <div className="row"><span>Pool spread</span><span>{fmtPct(v.end.spread_pct)} (max {rules.max_pool_spread_pct}%)</span></div>}
                {v.end && <div className="row"><span>Valid pools</span><span>{v.end.valid_pools} of {v.end.pools.length}</span></div>}
                {Object.entries(v.numbers)
                  .filter(([k]) => /change|gain/.test(k))
                  .slice(0, 4)
                  .map(([k, val]) => (
                    <div className="row" key={k}><span>{k.replace(/_/g, " ")}</span><span>{String(val)}</span></div>
                  ))}
                {v.no_contest && <div className="row"><span>No-contest reason</span><span>{v.no_contest.code}</span></div>}
                <div className="row"><span>Points</span><span>{row.points} each side</span></div>
                <div className="row"><span>Verdict hash</span><span className="hash">{row.verdict_hash}</span></div>
                {row.final_hash && <div className="row"><span>Final hash</span><span className="hash">{row.final_hash}</span></div>}
              </div>
              <p className="small muted" style={{ marginTop: 12 }}>
                Price data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> (GeckoTerminal onchain pools).
              </p>
            </section>
          ) : (
            <section className="sheet receipt">
              <div className="eyebrow">Verdict</div>
              <div className="big" style={{ marginTop: 6, color: "var(--ink-3)" }}>
                {row.status === "CANCELLED" ? "Cancelled" : row.status === "EXPIRED" ? "Expired" : row.status === "REJECTED" ? "Not refereed" : "Pending"}
              </div>
              <p style={{ marginTop: 10, color: "var(--ink-2)" }}>
                {row.status === "REJECTED"
                  ? row.last_error
                  : t
                    ? <>Whistle settles this automatically {rules.settle_delay_min} minutes after the deadline (<LocalTime iso={t.deadline_utc} />), once the minute candles are final.</>
                    : "Still being drafted in the group."}
              </p>
            </section>
          )}

          {/* Polymarket-style Rules + Resolution source */}
          {t && (
            <section className="sheet">
              <div className="box">
                <h3>Rules</h3>
                <dl className="kv">
                  <dt>Claim (Side A)</dt>
                  <dd>{claimText(t)}</dd>
                  <dt>Side A</dt>
                  <dd>{who(m, row.challenger_id, "challenger")}</dd>
                  <dt>Side B</dt>
                  <dd>{row.opponent_id ? who(m, row.opponent_id, "opponent") : "open"}</dd>
                  <dt>Deadline</dt>
                  <dd>
                    {fmtLocal(t.deadline_utc, t.tz_display)} · {t.deadline_utc.slice(0, 16).replace("T", " ")} UTC
                  </dd>
                  {t.start_utc && (
                    <>
                      <dt>Measured from</dt>
                      <dd>{t.start_utc.slice(0, 16).replace("T", " ")} UTC</dd>
                    </>
                  )}
                  <dt>Token</dt>
                  <dd>
                    {t.token.name} ({t.token.symbol}) · <a className="hash" href={explorerAddress(t.token.mint)} target="_blank" rel="noreferrer">{t.token.mint}</a>
                  </dd>
                  {t.other_token && (
                    <>
                      <dt>Versus</dt>
                      <dd>
                        {t.other_token.name} · <span className="hash">{t.other_token.mint}</span>
                      </dd>
                    </>
                  )}
                  <dt>Equal counts as</dt>
                  <dd>not above, not below (strict comparison)</dd>
                  <dt>Rules hash</dt>
                  <dd className="hash">{row.terms_hash ?? "not locked yet"}</dd>
                </dl>
              </div>
              <div className="box">
                <h3>Resolution source</h3>
                <p className="small" style={{ color: "var(--ink-2)" }}>
                  CoinGecko onchain minute candles (<code>/onchain/networks/solana/pools/&#123;pool&#125;/ohlcv/minute</code>) from up to {rules.max_pools} pools fixed at lock. Each pool&apos;s price is the median of its {rules.window_min} one-minute closes before the deadline (a minute without trades carries the last close, up to {rules.max_staleness_min} min old). The final price is the median across pools.
                  NO CONTEST if fewer than {rules.min_valid_pools} pools are valid, pools disagree by more than {rules.max_pool_spread_pct}%, any close in the window is more than {rules.spike_ratio}× the window median, or data stays unavailable after {rules.fetch_attempts} attempts in {rules.fetch_span_min} min.
                  The losing side can dispute within {rules.dispute_window_min} min: a second path (CoinGecko aggregated price) more than {rules.dispute_tolerance_pct}% away turns the verdict into NO CONTEST; it is never flipped.
                </p>
                {t.pools.length > 0 && (
                  <div className="scroll-x" style={{ marginTop: 12 }}>
                    <table className="t">
                      <thead>
                        <tr>
                          <th>Pool</th>
                          <th>DEX</th>
                          <th className="num">Liquidity at lock</th>
                        </tr>
                      </thead>
                      <tbody>
                        {t.pools.map((p) => (
                          <tr key={p.address}>
                            <td>
                              <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">{p.name}</a>
                            </td>
                            <td>{p.dex}</td>
                            <td className="num">${Math.round(p.liquidity_usd_at_lock).toLocaleString("en-US")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* On-chain receipts */}
          <section className="sheet box">
            <h3>On Solana ({cluster()})</h3>
            <dl className="kv">
              <dt>Challenge account</dt>
              <dd>
                <a className="hash" href={explorerAddress(challengePda(row.id).toBase58())} target="_blank" rel="noreferrer">{challengePda(row.id).toBase58()}</a>
              </dd>
              <dt>Rules locked</dt>
              <dd>{row.lock_tx ? <a className="hash" href={explorerTx(row.lock_tx)} target="_blank" rel="noreferrer">{row.lock_tx}</a> : <span className="muted">{row.terms_hash ? "pending, retried every tick" : "—"}</span>}</dd>
              <dt>Verdict committed</dt>
              <dd>{row.decide_tx ? <a className="hash" href={explorerTx(row.decide_tx)} target="_blank" rel="noreferrer">{row.decide_tx}</a> : <span className="muted">{row.verdict_hash ? "pending" : "—"}</span>}</dd>
              <dt>Final committed</dt>
              <dd>{row.final_tx ? <a className="hash" href={explorerTx(row.final_tx)} target="_blank" rel="noreferrer">{row.final_tx}</a> : <span className="muted">{row.final_hash ? "pending" : "—"}</span>}</dd>
            </dl>
            <p className="small muted" style={{ marginTop: 10 }}>
              The program refuses a verdict before the deadline, a second verdict, and a final that flips A to B. Hashes are SHA-256 of canonical JSON, so anyone can recompute them from this page&apos;s data.
            </p>
          </section>
        </div>

        <div className="stack">
          {t && m.chart.length > 0 && (
            <section className="sheet box">
              <h3>Last hour before the deadline</h3>
              <PriceChart
                series={m.chart}
                deadline={D}
                windowMin={rules.window_min}
                threshold={t.threshold ? Number(t.threshold) : undefined}
                final={v?.end?.p}
              />
            </section>
          )}

          {v?.end && (
            <section className="sheet box">
              <h3>Per-pool readings in the window</h3>
              <div className="scroll-x">
                <table className="t">
                  <thead>
                    <tr>
                      <th>Pool</th>
                      <th>Closes (oldest → newest)</th>
                      <th className="num">Median</th>
                    </tr>
                  </thead>
                  <tbody>
                    {v.end.pools.map((p) => (
                      <tr key={p.pool}>
                        <td>
                          {p.name}
                          <div className="small muted">{p.valid ? "valid" : `excluded: ${p.invalid_reason?.replace(/_/g, " ")}`}</div>
                        </td>
                        <td className="mono" style={{ fontSize: 12 }}>
                          {p.slots.map((s, i) => (
                            <span key={i} title={new Date(s.t * 1000).toISOString()} style={{ color: s.carried ? "var(--ink-3)" : undefined }}>
                              {fmtUsd(s.close)}
                              {s.carried ? "*" : ""}
                              {i < p.slots.length - 1 ? " · " : ""}
                            </span>
                          ))}
                          {p.spike && <div style={{ color: "var(--red)" }}>spike {p.spike.ratio.toFixed(1)}× median</div>}
                        </td>
                        <td className="num">{p.p_pool !== undefined ? fmtUsd(p.p_pool) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted" style={{ marginTop: 8 }}>* no trade that minute; last close carried forward.</p>
            </section>
          )}

          <section>
            <EvidenceLog steps={m.evidence} />
          </section>
        </div>
      </div>
    </div>
  );
}
