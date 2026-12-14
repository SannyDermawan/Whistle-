"use client";
import { useEffect, useRef, useState } from "react";

/** SVG chart with a hover crosshair: one-minute closes per pool before the deadline, the 5-minute window, the threshold. */
const COLORS = ["#83e9bc", "#7cc7ff", "#e8c27a", "#e7e7ea"];

export function PriceChart({
  series,
  deadline,
  windowMin,
  threshold,
  final,
  tone = "win",
}: {
  series: Array<{ name: string; candles: Array<[number, number]> }>;
  deadline: number;
  windowMin: number;
  threshold?: number;
  final?: number;
  tone?: "win" | "red" | "wait";
}) {
  const pts = series.flatMap((s) => s.candles);
  // Width follows the container so labels stay 11px on phones; height is fixed so nothing shifts.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.round(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 260;
  const L = 8;
  const R = W < 480 ? 78 : 92;
  const T = 14;
  const B = 26;
  const t0 = Math.min(...pts.map((p) => p[0]));
  const t1 = deadline;
  const ys = pts.map((p) => p[1]).concat(threshold !== undefined ? [threshold] : []).concat(final !== undefined ? [final] : []);
  let y0 = Math.min(...ys);
  let y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.12 || y1 * 0.01;
  y0 -= pad;
  y1 += pad;
  const x = (t: number) => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const fmt = (v: number) => {
    const d = Math.max(2, -Math.floor(Math.log10(Math.abs(v) || 1)) + 3);
    return "$" + v.toFixed(Math.min(d, 10));
  };
  const ticks = [y0 + pad, (y0 + y1) / 2, y1 - pad];
  const label = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
  const [hx, setHx] = useState<number | null>(null);
  // VAR review highlights the settle window while it replays the resolve steps.
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ phase: string; kind: string }>).detail;
      setFocus(d.phase === "resolve" || d.phase === "final" ? d.kind : null);
    };
    window.addEventListener("whistle:var", on);
    return () => window.removeEventListener("whistle:var", on);
  }, []);
  const toneC = tone === "red" ? "var(--red)" : tone === "wait" ? "var(--wait)" : "var(--win)";
  const tAt = (px: number) => t0 + ((px - L) / (W - L - R)) * (t1 - t0);
  // last close at or before the hovered minute, per pool (a close holds until the next trade)
  const at = (tt: number) =>
    series.map((s) => {
      let v: number | undefined;
      for (const c of s.candles) if (c[0] <= tt) v = c[1];
      return v;
    });
  if (pts.length < 2) return <p className="muted small">No minute candles to chart.</p>;
  const ht = hx === null ? null : Math.min(t1, Math.max(t0, tAt(hx)));
  const hv = ht === null ? [] : at(ht);
  return (
    <div className="chart" ref={box}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        height={H}
        role="img"
        aria-label="Minute closes per pool before the deadline"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHx(px >= L && px <= W - R ? px : null);
        }}
        onPointerLeave={() => setHx(null)}
      >
        <rect x={x(deadline - windowMin * 60)} y={T} width={x(deadline) - x(deadline - windowMin * 60)} height={H - T - B} className={`win-band${focus ? " on" : ""}`} />
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="rgba(255,255,255,.06)" />
            <text x={W - R + 6} y={y(v) + 4} fontSize="11" fill="#8b8b94" fontFamily="var(--mono)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {threshold !== undefined && (
          <g>
            <line x1={L} x2={W - R} y1={y(threshold)} y2={y(threshold)} stroke="#a1a1aa" strokeDasharray="4 4" strokeWidth="1.2" />
            <text x={W - R + 6} y={y(threshold) + 4} fontSize="11" fill="#ededef" fontFamily="var(--mono)" fontWeight="600">
              {fmt(threshold)}
            </text>
          </g>
        )}
        {series.map((s, i) => {
          const c = s.candles.filter((p) => p[0] <= deadline);
          if (!c.length) return null;
          // step line: a close holds until the next trade
          let d = `M${x(c[0]![0]).toFixed(1)},${y(c[0]![1]).toFixed(1)}`;
          for (let k = 1; k < c.length; k++) d += `H${x(c[k]![0]).toFixed(1)}V${y(c[k]![1]).toFixed(1)}`;
          d += `H${x(deadline).toFixed(1)}`;
          return <path key={i} d={d} pathLength={1} className="draw" style={{ ["--d" as string]: `${i * 140}ms` }} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="1.6" strokeLinejoin="round" opacity={0.9} />;
        })}
        {final !== undefined && <g className={`final-dot${focus === "compute" || focus === "decision" ? " on" : ""}`}><circle cx={x(deadline)} cy={y(final)} r="9" fill={toneC} opacity="0.18" /><circle cx={x(deadline)} cy={y(final)} r="4.5" fill={toneC} stroke="#000" strokeWidth="1.5" /></g>}
        {ht !== null && hx !== null && (
          <g className="xhair" pointerEvents="none">
            <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="rgba(255,255,255,.35)" strokeDasharray="2 3" />
            {hv.map((v, i) => (v === undefined ? null : <circle key={i} cx={hx} cy={y(v)} r="3.5" fill="#000" stroke={COLORS[i % COLORS.length]} strokeWidth="1.6" />))}
          </g>
        )}
        <line x1={x(deadline)} x2={x(deadline)} y1={T} y2={H - B} stroke="rgba(255,255,255,.4)" strokeWidth="1" />
        <text x={L} y={H - 8} fontSize="11" fill="#8b8b94" fontFamily="var(--mono)">
          {label(t0)} UTC
        </text>
        <text x={x(deadline - windowMin * 60) - 4} y={T + 12} fontSize="11" fill="#83e9bc" fontFamily="var(--mono)" textAnchor="end">
          window
        </text>
        <text x={x(deadline)} y={H - 8} fontSize="11" fill="#ededef" fontFamily="var(--mono)" textAnchor="end" fontWeight="600">
          {label(deadline)} deadline
        </text>
      </svg>
      <div className="xh-read mono" aria-live="off">
        {ht === null ? (
          <span className="muted">Hover or drag across the chart to read each pool&apos;s close</span>
        ) : (
          <>
            <b>{label(ht)} UTC</b>
            {hv.map((v, i) => (
              <span key={i}><i style={{ background: COLORS[i % COLORS.length] }} />{v === undefined ? "no trade yet" : fmt(v)}</span>
            ))}
          </>
        )}
      </div>
      <div className="legend">
        {series.map((s, i) => (
          <span key={i}>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            {s.name}
          </span>
        ))}
        {threshold !== undefined && (
          <span>
            <i style={{ background: "#a1a1aa" }} />
            threshold
          </span>
        )}
        <span>
          <i style={{ background: "rgba(131,233,188,.3)", height: 8 }} />
          {windowMin}-minute window
        </span>
      </div>
    </div>
  );
}
