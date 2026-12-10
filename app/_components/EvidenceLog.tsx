import type { EvidenceStep } from "@/src/agent/store";

type Step = EvidenceStep & { seq: number; phase: string };

function icon(s: Step): { ch: string; cls: string } {
  if (s.kind === "fetch") return s.status && s.status >= 400 ? { ch: "✕", cls: "bad" } : { ch: "↓", cls: "ok" };
  if (s.kind === "chain") return { ch: "◆", cls: "ok" };
  if (s.kind === "decision") return { ch: "■", cls: "warn" };
  if (s.kind === "compute") return { ch: "ƒ", cls: "ok" };
  return { ch: "·", cls: "" };
}

function body(s: Step): string {
  const lines: string[] = [];
  if (s.endpoint) lines.push(`endpoint  ${s.endpoint}`);
  if (s.url) lines.push(`url       ${s.url}`);
  if (s.params) lines.push(`params    ${JSON.stringify(s.params)}`);
  if (s.status !== undefined) lines.push(`status    ${s.status}${s.cached ? " (cached)" : ""}`);
  if (s.sha256) lines.push(`sha256    ${s.sha256}`);
  if (s.detail) lines.push(s.detail);
  if (s.numbers && s.title !== "Chart data") lines.push(JSON.stringify(s.numbers, null, 2));
  lines.push(`at        ${s.t}`);
  return lines.join("\n");
}

export function EvidenceLog({ steps }: { steps: Step[] }) {
  const shown = steps.filter((s) => s.title !== "Chart data");
  const fetches = shown.filter((s) => s.kind === "fetch").length;
  return (
    <div className="log">
      <div className="log-head">
        <span>Evidence log · {shown.length} steps · {fetches} CoinGecko calls</span>
        <span className="mono">every number traces to a call</span>
      </div>
      {shown.map((s) => {
        const ic = icon(s);
        const isUrl = s.kind === "chain" && s.detail?.startsWith("http");
        return (
          <details key={s.seq} id={`step-${s.seq}`}>
            <summary>
              <span className={`ic ${ic.cls}`}>{ic.ch}</span>
              <span>
                {s.title}
                {s.endpoint ? <span className="mono" style={{ color: "#7d7764" }}> {s.endpoint}</span> : null}
              </span>
              <span className="phase">
                {s.phase} #{s.seq}
              </span>
            </summary>
            <pre>
              {isUrl ? (
                <>
                  <a href={s.detail} target="_blank" rel="noreferrer">
                    {s.detail}
                  </a>
                  {"\n"}
                  {JSON.stringify(s.numbers)}
                </>
              ) : (
                body(s)
              )}
            </pre>
          </details>
        );
      })}
    </div>
  );
}
