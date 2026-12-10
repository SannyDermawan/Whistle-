"use client";
import { useEffect, useRef, useState } from "react";

/** Counts from 0 to `value` once, when first seen. Renders the final value without JS. */
export function CountUp({ value, ms = 1100, format = (n: number) => Math.round(n).toLocaleString("en-US") }: { value: number; ms?: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [v, setV] = useState(value);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      // only drop to 0 once counting really starts, so a late observer never shows a wrong number
      setV(0);
      const t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - t0) / ms);
        setV(value * (1 - Math.pow(1 - k, 4)));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      // land on the true value even if frames are throttled (background tab)
      fallback = setTimeout(() => setV(value), ms + 150);
    });
    let fallback: ReturnType<typeof setTimeout> | undefined;
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(fallback); };
  }, [value, ms]);
  return <span ref={ref} className="tnum">{format(v)}</span>;
}
