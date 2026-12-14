"use client";

import { useEffect, useState, type ReactNode } from "react";

const FIRST_TOUCH = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;

/**
 * Skips layout of everything under the hero until the visitor does something (halves the first layout).
 * Sections get their real height before a link can jump to them, so anchors land where they should.
 * A page opened directly on #faq never skips anything: see `.below:not(:has(:target))` in globals.css.
 */
export default function BelowFold({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const reveal = () => setOpen(true);
    for (const e of FIRST_TOUCH) window.addEventListener(e, reveal, { once: true, passive: true });
    // arriving from another page through a client-side link to /#faq: :target is not set, so land it here
    const id = location.hash.slice(1);
    const raf = id && !document.querySelector(":target") ? requestAnimationFrame(() => { reveal(); requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "instant" })); }) : 0;
    return () => {
      cancelAnimationFrame(raf);
      for (const e of FIRST_TOUCH) window.removeEventListener(e, reveal);
    };
  }, []);

  return <div className={open ? undefined : "below"}>{children}</div>;
}
