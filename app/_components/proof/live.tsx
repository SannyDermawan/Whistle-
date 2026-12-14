"use client";
import { useEffect, useState } from "react";

export function fmtLeft(ms: number): string {
  if (ms <= 0) return "0s";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${String(sec).padStart(2, "0")}s`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Ticking time-left text. Renders a fixed-width placeholder on the server so nothing shifts. */
export function Clock({ to, done = "now" }: { to: string; done?: string }) {
  const now = useNow();
  if (now === null) return <span className="mono clock-t">--m --s</span>;
  const left = Date.parse(to) - now;
  return (
    <span className="mono clock-t" suppressHydrationWarning>
      {left > 0 ? fmtLeft(left) : done}
    </span>
  );
}

/** Dispute window that drains linearly (UMA challenge-period bar). */
export function DisputeBar({ to, minutes }: { to: string; minutes: number }) {
  const now = useNow();
  const total = minutes * 60_000;
  const left = now === null ? total : Math.max(0, Date.parse(to) - now);
  return (
    <div className="dbar" suppressHydrationWarning>
      <div className="dbar-track" role="progressbar" aria-label="Dispute window remaining" aria-valuemin={0} aria-valuemax={minutes * 60} aria-valuenow={Math.round(left / 1000)}>
        <i style={{ transform: `scaleX(${left / total})` }} />
      </div>
      <span className="mono">{now === null ? "--m --s left" : left > 0 ? `${fmtLeft(left)} left` : "closed"}</span>
    </div>
  );
}

/** Local time of an ISO instant (falls back to UTC text on the server). */
export function LocalTime({ iso, withDate = true }: { iso: string; withDate?: boolean }) {
  const [s, setS] = useState<string | null>(null);
  useEffect(() => {
    setS(
      new Intl.DateTimeFormat(undefined, {
        ...(withDate ? { weekday: "short", day: "numeric", month: "short" } : {}),
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(new Date(iso)),
    );
  }, [iso, withDate]);
  return <span suppressHydrationWarning>{s ?? iso.slice(0, 16).replace("T", " ") + " UTC"}</span>;
}
