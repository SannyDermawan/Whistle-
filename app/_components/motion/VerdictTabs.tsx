"use client";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

/** Lifecycle tabs over the verdict list (UMA Explorer pattern) with a sliding indicator. */
export type Row = { id: string; token: string; claim: string; outcome: string | null; status: string };
const TABS = [
  { k: "all", l: "All" },
  { k: "live", l: "Live" },
  { k: "settled", l: "Settled" },
  { k: "nc", l: "No contest" },
] as const;

function bucket(r: Row): "live" | "settled" | "nc" {
  if (!r.outcome) return "live";
  return r.outcome === "NO_CONTEST" ? "nc" : "settled";
}

function Chip({ r }: { r: Row }) {
  if (!r.outcome) return <span className="chip live"><span className="pulse" style={{ width: 7, height: 7 }} />{r.status === "LOCKED" ? "Locked" : "Settling"}</span>;
  if (r.outcome === "NO_CONTEST") return <span className="chip nc"><i />No contest</span>;
  return <span className="chip win"><i />{r.outcome === "WIN_A" ? "Claim held" : "Claim failed"}</span>;
}

export function VerdictTabs({ rows }: { rows: Row[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["k"]>("all");
  const bar = useRef<HTMLDivElement>(null);
  const [ind, setInd] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const b = bar.current?.querySelector<HTMLButtonElement>(`[data-k="${tab}"]`);
    if (b) setInd({ x: b.offsetLeft, w: b.offsetWidth });
  }, [tab]);
  const shown = rows.filter((r) => tab === "all" || bucket(r) === tab);
  const count = (k: string) => (k === "all" ? rows.length : rows.filter((r) => bucket(r) === k).length);
  return (
    <div className="sheet vt">
      <div className="vt-tabs" role="tablist" ref={bar}>
        {TABS.map((t) => (
          <button key={t.k} data-k={t.k} role="tab" aria-selected={tab === t.k} className={tab === t.k ? "on" : ""} onClick={() => setTab(t.k)}>
            {t.l} <span className="n">{count(t.k)}</span>
          </button>
        ))}
        <i className="vt-ind" style={{ transform: `translateX(${ind.x}px)`, width: ind.w }} />
      </div>
      <div key={tab} className="vt-list">
        {shown.length === 0 && <p className="small muted" style={{ padding: 16 }}>Nothing here yet.</p>}
        {shown.map((c, i) => (
          <Link key={c.id} href={`/c/${c.id}`} className="list-row" style={{ ["--i" as string]: i }}>
            <span className="c">
              <span className="mono muted">{c.token}</span> {c.claim}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Chip r={c} />
              <span className="go" aria-hidden>→</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
