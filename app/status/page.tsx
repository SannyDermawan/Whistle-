import type { Metadata } from "next";
import { getStatus } from "@/src/web/data";
import { explorerAddress } from "@/src/solana/client";
import { CountUp } from "../_components/motion/CountUp";

export const metadata: Metadata = { title: "Status" };
export const dynamic = "force-dynamic";

const ORDER = ["CLARIFY", "OPEN", "LOCKED", "RESOLVING", "DECIDED", "DISPUTED", "FINAL", "EXPIRED", "CANCELLED", "REJECTED"];

function age(sec: number): string {
  if (sec < 120) return `${sec}s`;
  if (sec < 7200) return `${Math.round(sec / 60)} min`;
  return sec < 172800 ? `${Math.round(sec / 3600)} h` : `${Math.round(sec / 86400)} days`;
}

export default async function Status() {
  const s = await getStatus();
  const hbAge = s.heartbeat ? Math.round((Date.now() - Date.parse(s.heartbeat)) / 1000) : null;
  const healthy = hbAge !== null && hbAge < 120;
  return (
    <div className="wrap">
      <div className="page-head">
        <div className="eyebrow">System status</div>
        <h1 style={{ marginTop: 8, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          Referee loop
          {healthy ? <span className="chip win"><i />running</span> : <span className="chip nc"><i />{hbAge === null ? "never ran" : "stalled"}</span>}
        </h1>
        <p className="muted" style={{ marginTop: 8 }}>
          Last heartbeat {hbAge === null ? "—" : `${age(hbAge)} ago`}. The loop resolves due challenges, retries failed fetches and chain writes, and closes dispute windows. State is in SQLite, so a restart picks up where it left off.
        </p>
      </div>
      <div className="stat-grid">
        <div>
          <div className="eyebrow">Settled</div>
          <div className="v"><CountUp value={(s.counts.FINAL ?? 0) + (s.counts.DECIDED ?? 0)} /></div>
        </div>
        <div>
          <div className="eyebrow">Waiting for deadline</div>
          <div className="v"><CountUp value={(s.counts.LOCKED ?? 0) + (s.counts.RESOLVING ?? 0)} /></div>
        </div>
        <div>
          <div className="eyebrow">LLM spend today</div>
          <div className="v">${s.llmToday.toFixed(3)}</div>
          <div className="small muted">budget ${s.llmBudget.toFixed(2)}/day · total ${s.llmTotal.toFixed(3)}</div>
        </div>
        <div>
          <div className="eyebrow">CoinGecko calls 24h</div>
          <div className="v"><CountUp value={s.cgCalls24h} /></div>
          <div className="small muted">mode: {s.cgMode}</div>
        </div>
      </div>

      <div className="grid2" style={{ marginTop: 16, alignItems: "start" }}>
        <section className="sheet box">
          <h2>Challenges by state</h2>
          <table className="t">
            <tbody>
              {ORDER.map((k) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td className="num">{s.counts[k] ?? 0}</td>
                </tr>
              ))}
              <tr>
                <td>API verdicts</td>
                <td className="num">{s.apiVerdicts}</td>
              </tr>
              <tr>
                <td>Chain writes pending</td>
                <td className="num">{s.pendingChain}</td>
              </tr>
            </tbody>
          </table>
          <p className="small muted" style={{ marginTop: 10 }}>
            Solana {s.cluster} · program{" "}
            <a className="hash" href={explorerAddress(s.programId)} target="_blank" rel="noreferrer">
              {s.programId}
            </a>
          </p>
        </section>
        <section className="sheet box">
          <h2>Recent failures</h2>
          {s.failures.length === 0 ? (
            <p className="muted small">None recorded.</p>
          ) : (
            <table className="t">
              <tbody>
                {s.failures.map((f, i) => (
                  <tr key={i}>
                    <td className="mono" style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                      {f.created_at.slice(5, 16).replace("T", " ")}
                    </td>
                    <td>
                      <b className="small">{f.scope}</b>
                      {f.ref ? <span className="mono small muted"> {f.ref}</span> : null}
                      <div className="small muted" style={{ overflowWrap: "anywhere" }}>{f.message.slice(0, 180)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
