"use client";
import { useEffect, useRef, useState } from "react";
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
  // "Replay run" (GitHub Actions pattern): steps tick through queued → running → done, in recorded order.
  const [k, setK] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);
  const replay = () => {
    if (timer.current) clearInterval(timer.current);
    setK(0);
    timer.current = setInterval(() => {
      setK((v) => {
        if (v === null || v >= shown.length) { if (timer.current) clearInterval(timer.current); return null; }
        return v + 1;
      });
    }, 320);
  };
  return (
    <div className={`log${k !== null ? " replaying" : ""}`}>
      <div className="log-head">
        <span>Evidence log · {shown.length} steps · {fetches} CoinGecko calls</span>
        <button type="button" className="replay" onClick={replay} disabled={k !== null}>
          {k === null ? "↻ Replay run" : `Step ${Math.min(k + 1, shown.length)} of ${shown.length}`}
        </button>
      </div>
      {shown.map((s, idx) => {
        const base = icon(s);
        const state = k === null ? "done" : idx < k ? "done" : idx === k ? "run" : "queued";
        const ic = state === "done" ? base : { ch: "", cls: state };
        const isUrl = s.kind === "chain" && s.detail?.startsWith("http");
        return (
          <details key={s.seq} id={`step-${s.seq}`} className={state}>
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
