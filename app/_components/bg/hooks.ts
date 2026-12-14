"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const reducedSubscribe = (cb: () => void) => {
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function useReducedMotion() {
  return useSyncExternalStore(
    reducedSubscribe,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/**
 * Elapsed milliseconds while `play` is true, finishing at `end`.
 * When not playing (or with reduced motion) it returns `end`, i.e. the final frame.
 */
export function useClock(play: boolean, end: number) {
  const reduced = useReducedMotion();
  const [t, setT] = useState(0);

  useEffect(() => {
    if (!play || reduced) return;
    const start = performance.now();
    let raf = 0;
    let last = -1;
    const loop = (now: number) => {
      const e = Math.min(end, now - start);
      const q = Math.floor(e / 33);
      if (q !== last) {
        last = q;
        setT(e);
      }
      if (e < end) raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      setT(0);
    };
  }, [play, reduced, end]);

  return play && !reduced ? t : end;
}

/* ---------- live Solana slot, one shared poller ----------
 * Reads the public cluster endpoint only (never a private RPC URL from env), every POLL_MS. */

export const SLOT_SECONDS = 0.4; // Solana's target slot time
export const POLL_MS = 2000;

const PUBLIC_RPC: Record<string, string> = {
  devnet: "https://api.devnet.solana.com",
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
};

type SlotState = { slot: number | null; error: boolean; at: number };
let state: SlotState = { slot: null, error: false, at: 0 };
let endpoint: string = PUBLIC_RPC.devnet!;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

async function poll() {
  if (document.visibilityState === "hidden") return;
  try {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [{ commitment: "confirmed" }] }),
    });
    const j = (await r.json()) as { result?: number };
    state = typeof j.result === "number" ? { slot: j.result, error: false, at: Date.now() } : { ...state, error: true };
  } catch {
    state = { ...state, error: true };
  }
  listeners.forEach((l) => l());
}

function subscribeSlot(cb: () => void) {
  listeners.add(cb);
  if (listeners.size === 1) {
    void poll();
    timer = setInterval(poll, POLL_MS);
  }
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const serverSlot: SlotState = { slot: null, error: false, at: 0 };

/** Live slot of the cluster Whistle writes to. Only public clusters are polled; localnet shows a dash. */
export function useLiveSlot(cluster = "devnet") {
  const url = PUBLIC_RPC[cluster];
  if (typeof window !== "undefined" && url) endpoint = url;
  return useSyncExternalStore(PUBLIC_RPC[cluster] ? subscribeSlot : () => () => {}, () => state, () => serverSlot);
}

export function formatNum(n: number | null) {
  return n === null ? "—" : n.toLocaleString("en-US");
}

/* ---------- section reveal on scroll ---------- */
export function useInView<T extends Element>(rootMargin = "0px 0px 12% 0px") {
  const [el, setEl] = useState<T | null>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!el || seen) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setSeen(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen, rootMargin]);
  return [setEl, seen] as const;
}
