"use client";
import { useEffect, useRef, type ElementType, type ReactNode, type CSSProperties } from "react";

/** Adds `in` once the element scrolls into view. `kids` staggers direct children instead. */
export function Reveal({ as: Tag = "div", kids = false, className = "", style, children, threshold = 0.15 }: { as?: ElementType; kids?: boolean; className?: string; style?: CSSProperties; children: ReactNode; threshold?: number }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) { el.classList.add("in"); io.disconnect(); }
      },
      { threshold, rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [threshold]);
  return <Tag ref={ref} className={`${kids ? "rv-kids" : "rv"} ${className}`} style={style}>{children}</Tag>;
}
