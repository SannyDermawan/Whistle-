"use client";
import { useState } from "react";

/** SVG chart with a hover crosshair: one-minute closes per pool before the deadline, the 5-minute window, the threshold. */
const COLORS = ["#16150f", "#2856c7", "#b2721b", "#1e7a4c"];

export function PriceChart({
  series,
  deadline,
  windowMin,
  threshold,
  final,
}: {
  series: Array<{ name: string; candles: Array<[number, number]> }>;
  deadline: number;
  windowMin: number;
  threshold?: number;
  final?: number;
}) {
  const pts = series.flatMap((s) => s.candles);
  if (pts.length < 2) return <p className="muted small">No minute candles to chart.</p>;
  const W = 720;
  const H = 260;
  const L = 8;
  const R = 92;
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
  const tAt = (px: number) => t0 + ((px - L) / (W - L - R)) * (t1 - t0);
  // last close at or before the hovered minute, per pool (a close holds until the next trade)
  const at = (tt: number) =>
    series.map((s) => {
      let v: number | undefined;
      for (const c of s.candles) if (c[0] <= tt) v = c[1];
      return v;
    });
  const ht = hx === null ? null : Math.min(t1, Math.max(t0, tAt(hx)));
  const hv = ht === null ? [] : at(ht);
  return (
    <div className="chart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Minute closes per pool before the deadline"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * W;
          setHx(px >= L && px <= W - R ? px : null);
        }}
        onPointerLeave={() => setHx(null)}
      >
        <rect x={x(deadline - windowMin * 60)} y={T} width={x(deadline) - x(deadline - windowMin * 60)} height={H - T - B} fill="#f8ecc3" />
        {ticks.map((v, i) => (
          <g key={i}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="#e3dccd" />
            <text x={W - R + 6} y={y(v) + 4} fontSize="11" fill="#807b6c" fontFamily="var(--mono)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {threshold !== undefined && (
          <g>
            <line x1={L} x2={W - R} y1={y(threshold)} y2={y(threshold)} stroke="#cf3b2a" strokeDasharray="5 4" strokeWidth="1.4" />
            <text x={W - R + 6} y={y(threshold) + 4} fontSize="11" fill="#cf3b2a" fontFamily="var(--mono)" fontWeight="600">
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
        {final !== undefined && <circle cx={x(deadline)} cy={y(final)} r="4.5" fill="#f2c230" stroke="#16150f" strokeWidth="1.5" className="final-dot" />}
        {ht !== null && hx !== null && (
          <g className="xhair" pointerEvents="none">
            <line x1={hx} x2={hx} y1={T} y2={H - B} stroke="#16150f" strokeDasharray="2 3" />
            {hv.map((v, i) => (v === undefined ? null : <circle key={i} cx={hx} cy={y(v)} r="3.5" fill="#fff" stroke={COLORS[i % COLORS.length]} strokeWidth="1.6" />))}
          </g>
        )}
        <line x1={x(deadline)} x2={x(deadline)} y1={T} y2={H - B} stroke="#16150f" strokeWidth="1" />
        <text x={L} y={H - 8} fontSize="11" fill="#807b6c" fontFamily="var(--mono)">
          {label(t0)} UTC
        </text>
        <text x={x(deadline - windowMin * 60)} y={H - 8} fontSize="11" fill="#6b5300" fontFamily="var(--mono)" textAnchor="middle">
          window
        </text>
        <text x={x(deadline)} y={H - 8} fontSize="11" fill="#16150f" fontFamily="var(--mono)" textAnchor="end" fontWeight="600">
          {label(deadline)} deadline
        </text>
      </svg>
      <div className="xh-read mono" aria-live="off">
        {ht === null ? (
          <span className="muted">Hover the chart to read each pool&apos;s close</span>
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
            <i style={{ background: "#cf3b2a" }} />
            threshold
          </span>
        )}
        <span>
          <i style={{ background: "#f2c230", height: 8 }} />
          {windowMin}-minute window
        </span>
      </div>
    </div>
  );
}
