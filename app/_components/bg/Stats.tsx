"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useInView, useReducedMotion } from "./hooks";
import Reveal from "./Reveal";

/** Counts from 0 to `to` once it scrolls into view. */
function CountUp({ to, suffix = "", decimals = 0 }: { to: number; suffix?: string; decimals?: number }) {
  const reduced = useReducedMotion();
  const [ref, seen] = useInView<HTMLSpanElement>();
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!seen || reduced) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 1400);
      setN(to * (1 - Math.pow(1 - t, 4)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [seen, reduced, to]);
  const shown = reduced ? to : seen ? n : 0;
  return (
    <span ref={ref} className="tabular-nums">
      {shown.toFixed(decimals)}
      {suffix}
    </span>
  );
}

export type StatItem = { value: number; suffix?: string; decimals?: number; of?: number; caption: ReactNode };

/** Real numbers only: the database and the last `npm run eval`. */
export default function Stats({ items }: { items: StatItem[] }) {
  return (
    <section className="hairline-t">
      <div className="mx-auto w-full max-w-[1280px] px-4 lg:px-6">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4">
          {items.map((s, i) => (
            <Reveal
              key={i}
              delay={i * 80}
              className={`py-10 sm:py-14 lg:px-8 ${i > 0 ? "border-t border-line lg:border-l lg:border-t-0" : "lg:pl-0"} ${i === 1 ? "sm:border-l sm:border-t-0 lg:border-l" : ""} ${i === 2 ? "sm:border-t lg:border-t-0" : ""} ${i === 3 ? "sm:border-l sm:border-t lg:border-t-0" : ""}`}
            >
              <p className="font-mono text-[clamp(2.4rem,4.2vw,3.5rem)] font-light leading-none tracking-[-0.04em]">
                <CountUp to={s.value} suffix={s.suffix} decimals={s.decimals} />
                {s.of !== undefined && <span className="text-white/35">/{s.of}</span>}
              </p>
              <p className="mt-4 max-w-[16rem] text-[14px] leading-5 text-muted">{s.caption}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
