"use client";
import { useEffect, useState } from "react";

function fmt(ms: number): string {
  if (ms <= 0) return "now";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${sec}s`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

export function Countdown({ to, prefix = "in " }: { to: string; prefix?: string }) {
  const target = Date.parse(to);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className="mono">…</span>;
  const left = target - now;
  return <span className="mono" suppressHydrationWarning>{left > 0 ? prefix + fmt(left) : "passed"}</span>;
}

export function LocalTime({ iso }: { iso: string }) {
  const [s, setS] = useState<string | null>(null);
  useEffect(() => {
    setS(
      new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso)),
    );
  }, [iso]);
  return <span suppressHydrationWarning>{s ?? iso.slice(0, 16).replace("T", " ") + " UTC"}</span>;
}

/** Dispute window as a draining ring (UMA Explorer pattern), with the time left beside it. */
export function DisputeRing({ to, minutes }: { to: string; minutes: number }) {
  const target = Date.parse(to);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const total = minutes * 60_000;
  const left = now === null ? total : Math.max(0, target - now);
  const C = 2 * Math.PI * 7;
  return (
    <span className="dring" suppressHydrationWarning>
      <svg viewBox="0 0 18 18" aria-hidden>
        <circle cx="9" cy="9" r="7" className="bg" />
        <circle cx="9" cy="9" r="7" className="fg" style={{ strokeDasharray: C, strokeDashoffset: C * (1 - left / total) }} />
      </svg>
      <span className="mono">{now === null ? "…" : left > 0 ? "closes in " + fmt(left) : "closed"}</span>
    </span>
  );
}
