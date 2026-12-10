"use client";
import { useEffect } from "react";

/** Thin yellow reading-progress line and a frosted nav once the page has scrolled. */
export function ScrollProgress() {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".progress");
    const nav = document.querySelector<HTMLElement>(".nav");
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = document.documentElement.scrollHeight - innerHeight;
        bar?.style.setProperty("--p", String(h > 0 ? Math.min(1, scrollY / h) : 0));
        nav?.classList.toggle("scrolled", scrollY > 8);
      });
    };
    on();
    addEventListener("scroll", on, { passive: true });
    addEventListener("resize", on);
    return () => { removeEventListener("scroll", on); removeEventListener("resize", on); };
  }, []);
  return <div className="progress" aria-hidden />;
}
