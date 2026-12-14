"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { VarStep } from "./model";

/**
 * VAR review: replays the recorded resolution one evidence step at a time.
 * Monitor (current step) + step rail + transport. Space plays/pauses, arrows step.
 * Every value shown is read from the stored evidence log; nothing is recomputed here.
 */
const PHASES: Record<string, string> = { draft: "Draft", lock: "Kick-off", resolve: "Deadline", dispute: "VAR", final: "Full time" };
const STEP_MS = 1100;

function Glyph({ s }: { s: VarStep }) {
  const bad = s.kind === "fetch" && s.status !== undefined && s.status >= 400;
  const cls = bad ? "bad" : s.kind;
  const paths: Record<string, React.ReactNode> = {
    fetch: <path d="M8 3v7m0 0L5 7m3 3 3-3M4 13h8" />,
    compute: <path d="M4 5h8M4 8h8M4 11h5" />,
    decision: <path d="M5 3h6v10H5z" />,
    chain: <path d="M6.5 9.5l3-3M7 5l1-1a2.1 2.1 0 0 1 3 3l-1 1M9 11l-1 1a2.1 2.1 0 0 1-3-3l1-1" />,
    note: <path d="M4 5h8M4 8h6" />,
    bad: <path d="M5 5l6 6M11 5l-6 6" />,
  };
  return (
    <span className={`vg ${cls}`} aria-hidden>
      <svg viewBox="0 0 16 16">{paths[cls] ?? paths.note}</svg>
    </span>
  );
}

function short(v: string, n = 10) {
  return v.length > n * 2 + 1 ? `${v.slice(0, n)}…${v.slice(-6)}` : v;
}

function fmtVal(k: string, v: unknown): React.ReactNode {
  if (v === null || v === undefined) return "—";
  if (typeof v === "number" && /(^|_)at$/.test(k) && v > 1e9 && v < 1e10) return <span className="mono">{new Date(v * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC</span>;
  if (typeof v === "number") return <span className="mono">{Number.isInteger(v) ? v.toLocaleString("en-US") : String(+v.toPrecision(8))}</span>;
  if (typeof v === "string") return /hash|tx|sha|digest/.test(k) ? <span className="mono" title={v}>{short(v)}</span> : v;
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v) && v.every((x) => x && typeof x === "object" && "name" in x)) {
    return (
      <span className="v-pools">
        {(v as Array<Record<string, unknown>>).slice(0, 6).map((p, i) => (
          <span key={i} className={p.valid === false ? "off" : ""}>
            <b>{String(p.name).slice(0, 28)}</b>
            {p.p_pool !== undefined ? <span className="mono">{String(+Number(p.p_pool).toPrecision(6))}</span> : p.liquidity_usd !== undefined ? <span className="mono">${Math.round(Number(p.liquidity_usd)).toLocaleString("en-US")}</span> : null}
            {p.valid === false && p.invalid_reason ? <em>{String(p.invalid_reason).replace(/_/g, " ")}</em> : null}
          </span>
        ))}
      </span>
    );
  }
  const j = JSON.stringify(v);
  return <span className="mono">{j.length > 140 ? j.slice(0, 140) + "…" : j}</span>;
}

function Monitor({ s, n, total }: { s: VarStep; n: number; total: number }) {
  const rows: Array<[string, React.ReactNode]> = [];
  if (s.endpoint) rows.push(["Endpoint", <span className="mono" key="e">{s.endpoint}</span>]);
  if (s.status !== undefined) rows.push(["HTTP", <span className="mono" key="s">{s.status}{s.cached ? " · cached" : ""}</span>]);
  if (s.params) rows.push(["Params", fmtVal("params", s.params)]);
  if (s.sha256) rows.push(["Response sha256", <span className="mono" key="h" title={s.sha256}>{short(s.sha256, 12)}</span>]);
  for (const [k, v] of Object.entries(s.numbers ?? {}).slice(0, 10)) rows.push([k.replace(/_/g, " "), fmtVal(k, v)]);
  if (s.detail && !s.detail.startsWith("http")) rows.push(["Detail", s.detail]);
  return (
    <div className="v-mon" key={s.seq}>
      <div className="v-mon-h">
        <span className="v-phase">{PHASES[s.phase] ?? s.phase}</span>
        <span className="mono muted">
          step {n + 1}/{total} · {s.kind}
        </span>
      </div>
      <div className="v-mon-title">
        <Glyph s={s} />
        <h4>{s.title}</h4>
      </div>
      <dl className="v-kv">
        {rows.map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        <div>
          <dt>Recorded</dt>
          <dd className="mono">{s.t.replace("T", " ").slice(0, 19)} UTC</dd>
        </div>
      </dl>
      {s.link && (
        <a className="v-link" href={s.link} target="_blank" rel="noreferrer">
          {s.kind === "chain" ? "Open transaction on Solana Explorer" : "Open source"} <span aria-hidden>↗</span>
        </a>
      )}
    </div>
  );
}

export function VarReview({ steps, fetches }: { steps: VarStep[]; fetches: number }) {
  // open on the step that decided the price (richest evidence), else the last decision
  const priceStep = steps.findIndex((s) => s.phase === "resolve" && s.kind === "compute");
  const start = priceStep >= 0 ? priceStep : Math.max(0, steps.map((s) => s.kind).lastIndexOf("decision"));
  const [idx, setIdx] = useState(start);
  const [playing, setPlaying] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rail = useRef<HTMLOListElement>(null);
  const root = useRef<HTMLDivElement>(null);

  const announce = useCallback(
    (i: number) => {
      const s = steps[i];
      if (s) window.dispatchEvent(new CustomEvent("whistle:var", { detail: { phase: s.phase, kind: s.kind } }));
    },
    [steps],
  );

  useEffect(() => {
    if (!playing) return;
    timer.current = setTimeout(() => {
      if (idx >= steps.length - 1) {
        setPlaying(false);
        setReviewed(true);
      } else setIdx(idx + 1);
    }, STEP_MS);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [playing, idx, steps.length]);

  useEffect(() => {
    if (!reviewed && !playing) return;
    announce(idx);
    const el = rail.current?.querySelector<HTMLElement>(`[data-i="${idx}"]`);
    const box = rail.current;
    if (el && box) box.scrollTo({ top: el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [idx, playing, reviewed, announce]);

  const go = (i: number) => {
    setReviewed(true);
    setIdx(Math.max(0, Math.min(steps.length - 1, i)));
  };
  const toggle = () => {
    setReviewed(true);
    if (playing) return setPlaying(false);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return go(idx + 1 > steps.length - 1 ? 0 : idx + 1);
    if (idx >= steps.length - 1 || !reviewed) setIdx(0);
    setPlaying(true);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLElement && e.target.closest("a")) return;
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      toggle();
    } else if (e.key === "ArrowRight" || e.key === "j") {
      e.preventDefault();
      setPlaying(false);
      go(idx + 1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPlaying(false);
      go(idx - 1);
    }
  };

  if (!steps.length) {
    return (
      <section className="card var" aria-label="VAR review">
        <div className="card-h">
          <h3>VAR review</h3>
        </div>
        <p className="card-b muted small">No evidence recorded yet. Steps appear here as Whistle drafts, locks and settles.</p>
      </section>
    );
  }

  const cur = steps[idx]!;
  let lastPhase = "";
  return (
    <section className={`card var${playing ? " playing" : ""}`} aria-label="VAR review" ref={root} tabIndex={-1} onKeyDown={onKey}>
      <div className="card-h">
        <div className="var-title">
          <span className="var-badge" aria-hidden>
            VAR
          </span>
          <h3>Review the call</h3>
        </div>
        <span className="mono muted small">
          {steps.length} steps · {fetches} CoinGecko calls
        </span>
      </div>
      <div className="var-progress" aria-hidden>
        <i style={{ transform: `scaleX(${(idx + 1) / steps.length})` }} />
      </div>
      <div className="var-body">
        <div className="var-screen" aria-live="polite">
          <Monitor s={cur} n={idx} total={steps.length} />
        </div>
        <ol className="var-rail" ref={rail} aria-label="Evidence steps">
          {steps.map((s, i) => {
            const head = s.phase !== lastPhase ? (lastPhase = s.phase) : null;
            const state = i === idx ? "cur" : reviewed && i < idx ? "seen" : !reviewed ? "seen" : "";
            return (
              <li key={s.seq} data-i={i} className={state}>
                {head && <div className="var-ph">{PHASES[head] ?? head}</div>}
                <button type="button" onClick={() => { setPlaying(false); go(i); }} aria-current={i === idx ? "step" : undefined}>
                  <span className="mono var-n">{String(i + 1).padStart(2, "0")}</span>
                  <Glyph s={s} />
                  <span className="var-t">
                    {s.title}
                    {s.endpoint && <span className="mono">{s.endpoint}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="var-transport">
        <button type="button" className="tbtn" onClick={() => { setPlaying(false); go(0); }} aria-label="First step">
          <svg viewBox="0 0 16 16" aria-hidden><path d="M4 3v10M12 3 6 8l6 5z" /></svg>
        </button>
        <button type="button" className="tbtn" onClick={() => { setPlaying(false); go(idx - 1); }} aria-label="Previous step" disabled={idx === 0}>
          <svg viewBox="0 0 16 16" aria-hidden><path d="M10 3 5 8l5 5" /></svg>
        </button>
        <button type="button" className="tbtn play" onClick={toggle} aria-label={playing ? "Pause review" : "Play review from the start"}>
          {playing ? (
            <svg viewBox="0 0 16 16" aria-hidden><path d="M5 3v10M11 3v10" /></svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden><path d="M5 3v10l8-5z" className="fill" /></svg>
          )}
          <span>{playing ? "Pause" : reviewed && idx === steps.length - 1 ? "Replay" : "Play review"}</span>
        </button>
        <button type="button" className="tbtn" onClick={() => { setPlaying(false); go(idx + 1); }} aria-label="Next step" disabled={idx === steps.length - 1}>
          <svg viewBox="0 0 16 16" aria-hidden><path d="m6 3 5 5-5 5" /></svg>
        </button>
        <span className="var-keys mono muted" aria-hidden>
          space · ← →
        </span>
      </div>
    </section>
  );
}
