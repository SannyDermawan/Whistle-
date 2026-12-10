import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getContest, contestTerms, entries, type ContestVerdict } from "@/src/agent/contest";
import { getEvidence } from "@/src/agent/store";
import { getRules } from "@/src/core/rules";
import { fmtUsd } from "@/src/core/explain";
import { contestPdas, explorerAddress, explorerTx, cluster } from "@/src/solana/client";
import { EvidenceLog } from "../../_components/EvidenceLog";
import { Countdown } from "../../_components/Countdown";
import { FundContest } from "./FundContest";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const c = await getContest(id);
  return { title: c ? `Contest: ${c.title}` : "Contest" };
}

const ORDER = ["AWAITING_FUNDS", "OPEN", "CLOSED", "DECIDED", "FINAL"];

export default async function ContestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = await getContest(id);
  if (!c) notFound();
  const t = contestTerms(c);
  const list = await entries(id);
  const v = c.verdict_json ? (JSON.parse(c.verdict_json) as ContestVerdict) : null;
  const fin = c.final_json ? (JSON.parse(c.final_json) as { outcome: string }) : null;
  const prize = `${c.prize_lamports / LAMPORTS_PER_SOL} SOL`;
  const idx = ORDER.indexOf(c.status === "DISPUTED" ? "DECIDED" : c.status);
  const rules = getRules(t.rule_version);
  const vault = contestPdas(id).vault.toBase58();
  const steps = [
    { l: "Escrow funded", s: c.status === "AWAITING_FUNDS" ? "waiting for the organizer" : c.status === "EXPIRED" ? "never funded" : prize },
    { l: "Entries open", s: idx === 1 ? <Countdown to={c.entries_close_utc} prefix="close in " /> : `${list.length} entries` },
    { l: "Deadline", s: idx <= 2 ? <Countdown to={c.deadline_utc} /> : c.deadline_utc.slice(0, 16).replace("T", " ") },
    { l: "Result", s: v ? (v.outcome === "WINNER" ? `closest: ${v.winner!.guess}` : "no contest") : "—" },
    { l: c.pay_tx ? "Paid" : c.refund_tx ? "Refunded" : "Payout", s: c.pay_tx || c.refund_tx ? "on Solana" : fin ? "sending" : "after dispute window" },
  ];
  return (
    <div className="wrap" style={{ paddingTop: 28 }}>
      <div className="eyebrow">Community contest {c.id} · rule {t.rule_version}</div>
      <h1 style={{ fontSize: "clamp(26px, 4vw, 38px)", margin: "8px 0 20px" }}>Guess the {t.title}</h1>

      <div className="stepper five">
        {steps.map((s, i) => (
          <div key={i} className={`step ${c.status === "EXPIRED" && i === 0 ? "bad" : i < idx || c.status === "FINAL" ? "done" : i === idx ? "now" : "todo"}`}>
            <div className="n">{String(i + 1).padStart(2, "0")}</div>
            <div className="l">{s.l}</div>
            <div className="s">{s.s}</div>
          </div>
        ))}
      </div>

      <div className="grid2" style={{ marginTop: 16, alignItems: "start" }}>
        <div className="stack">
          <section className="sheet receipt">
            <div className="eyebrow">Prize</div>
            <div className="big" style={{ marginTop: 6 }}>{prize}</div>
            <p style={{ marginTop: 10, color: "var(--ink-2)" }}>
              Funded by the organizer into a Solana escrow. Members enter for free. The escrow pays the closest guess after the result is final; no contest or no entries refunds the organizer.
            </p>
            {c.status === "AWAITING_FUNDS" && (
              <div style={{ marginTop: 16 }}>
                <FundContest id={c.id} prize={prize} />
              </div>
            )}
            {v && (
              <div className="rows">
                {v.price !== undefined && <div className="row"><span>Price at deadline</span><span>{fmtUsd(v.price)}</span></div>}
                {v.winner && <div className="row"><span>Closest guess</span><span>{v.winner.username ? "@" + v.winner.username : "member"} · {v.winner.guess}</span></div>}
                {v.no_contest && <div className="row"><span>No contest</span><span>{v.no_contest.code}</span></div>}
                <div className="row"><span>Entries</span><span>{v.entries}</span></div>
                <div className="row"><span>Result hash</span><span className="hash">{c.verdict_hash}</span></div>
              </div>
            )}
            <p className="small muted" style={{ marginTop: 12 }}>
              Price data by <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">CoinGecko API</a> (GeckoTerminal onchain pools).
            </p>
          </section>

          <section className="sheet">
            <div className="box">
              <h3>Rules</h3>
              <dl className="kv">
                <dt>Question</dt>
                <dd>{t.token.name} ({t.token.symbol}) price in USD at {c.deadline_utc.slice(0, 16).replace("T", " ")} UTC</dd>
                <dt>Winner</dt>
                <dd>closest guess; a tie goes to the earliest entry</dd>
                <dt>Entries close</dt>
                <dd>{c.entries_close_utc.slice(0, 16).replace("T", " ")} UTC (one guess per member, free)</dd>
                <dt>Token</dt>
                <dd className="hash">{t.token.mint}</dd>
                <dt>Rules hash</dt>
                <dd className="hash">{c.terms_hash}</dd>
              </dl>
            </div>
            <div className="box">
              <h3>Resolution source</h3>
              <p className="small" style={{ color: "var(--ink-2)" }}>
                Same as challenges, rule {t.rule_version}: the median of each pool&apos;s {rules.window_min} one-minute closes before the deadline, then the median across these pools. No contest when pools disagree by more than {rules.max_pool_spread_pct}%, a spike, or too few valid pools. Entrants can dispute within {rules.dispute_window_min} minutes.
              </p>
              <ul className="small" style={{ marginTop: 8 }}>
                {t.pools.map((p) => (
                  <li key={p.address}>
                    <a href={`https://www.geckoterminal.com/solana/pools/${p.address}`} target="_blank" rel="noreferrer">{p.name}</a> · {p.dex} · ${Math.round(p.liquidity_usd_at_lock).toLocaleString("en-US")}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="sheet box">
            <h3>Escrow on Solana ({cluster()})</h3>
            <dl className="kv">
              <dt>Vault</dt>
              <dd><a className="hash" href={explorerAddress(vault)} target="_blank" rel="noreferrer">{vault}</a></dd>
              {c.organizer_wallet && (<><dt>Organizer</dt><dd className="hash">{c.organizer_wallet}</dd></>)}
              {c.fund_tx && (<><dt>Funded</dt><dd><a className="hash" href={explorerTx(c.fund_tx)} target="_blank" rel="noreferrer">{c.fund_tx}</a></dd></>)}
              {c.final_tx && (<><dt>Result committed</dt><dd><a className="hash" href={explorerTx(c.final_tx)} target="_blank" rel="noreferrer">{c.final_tx}</a></dd></>)}
              {(c.pay_tx || c.refund_tx) && (<><dt>{c.pay_tx ? "Paid" : "Refunded"}</dt><dd><a className="hash" href={explorerTx((c.pay_tx ?? c.refund_tx)!)} target="_blank" rel="noreferrer">{c.pay_tx ?? c.refund_tx}</a></dd></>)}
            </dl>
            <p className="small muted" style={{ marginTop: 10 }}>The program pays only after the contest is final, only on the referee&apos;s signature, and never more than the vault holds.</p>
          </section>
        </div>

        <div className="stack">
          <section className="sheet box">
            <h3>Entries ({list.length})</h3>
            {list.length === 0 ? (
              <p className="small muted">No entries yet. In the group: <code>/guess &lt;price in USD&gt;</code></p>
            ) : (
              <div className="scroll-x">
                <table className="t">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Member</th>
                      <th className="num">Guess</th>
                      <th className="num">{v?.price !== undefined ? "Off by" : "Entered"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(v?.ranking.length ? v.ranking : list.map((e) => ({ ...e, error_pct: NaN }))).map((r, i) => (
                      <tr key={r.tg_id}>
                        <td className="mono">{i + 1}</td>
                        <td>{r.username ? "@" + r.username : "member"}</td>
                        <td className="num">{r.guess}</td>
                        <td className="num">{Number.isFinite(r.error_pct) ? `${r.error_pct.toFixed(2)}%` : (list.find((e) => e.tg_id === r.tg_id)?.created_at.slice(5, 16).replace("T", " ") ?? "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <EvidenceLog steps={await getEvidence(id)} />
        </div>
      </div>
    </div>
  );
}
