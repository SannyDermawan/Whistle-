"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { formatNum, SLOT_SECONDS, useLiveSlot } from "./hooks";
import Reveal from "./Reveal";
import { Arrow, Container } from "./ui";

/**
 * One card: a live preview that fades into the label row, name bottom-left, "Explore" bottom-right.
 * A soft light follows the pointer, and the animations pause while the card is off screen.
 */
function Card({ href, label, example, children }: { href: string; label: string; example?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [live, setLive] = useState(true);
  const external = href.startsWith("http");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setLive(!!e?.isIntersecting), { rootMargin: "80px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const follow = (e: PointerEvent<HTMLAnchorElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - r.top}px`);
  };

  const cls =
    "bento-card group relative block h-[340px] overflow-hidden rounded-[20px] bg-card text-white no-underline shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] transition-[background-color,transform] duration-300 ease-[var(--ease-soft)] hover:bg-card-hi hover:text-white active:scale-[0.985] lg:h-[360px]";
  const inner = (
    <>
      <div aria-hidden className="absolute inset-0">
        {children}
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(380px circle at var(--mx, 50%) var(--my, 30%), rgba(255,255,255,0.07), transparent 65%)" }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[15] h-20 backdrop-blur-[3px]"
        style={{ WebkitMaskImage: "linear-gradient(to top, #000 45%, transparent)", maskImage: "linear-gradient(to top, #000 45%, transparent)" }}
      />
      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between bg-gradient-to-t from-card via-card/90 to-transparent px-6 pb-5 pt-12 transition-colors duration-300 group-hover:from-card-hi group-hover:via-card-hi/90">
        <span className="flex items-center gap-2 text-[17px] font-medium tracking-[-0.005em]">
          {label}
          {example && <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] font-normal text-white/55 ring-1 ring-white/[0.08]">Example</span>}
        </span>
        <span className="flex items-center gap-1.5 text-[16px] font-medium">
          Explore
          <Arrow className="transition-transform duration-300 ease-[var(--ease-soft)] group-hover:translate-x-1" />
        </span>
      </div>
    </>
  );
  if (external)
    return (
      <a ref={ref} href={href} target="_blank" rel="noopener noreferrer" data-live={live} onPointerMove={follow} className={cls}>
        {inner}
      </a>
    );
  if (href.startsWith("#"))
    return (
      <a ref={ref} href={href} data-live={live} onPointerMove={follow} className={cls}>
        {inner}
      </a>
    );
  return (
    <Link ref={ref} href={href} data-live={live} onPointerMove={follow} className={cls}>
      {inner}
    </Link>
  );
}

/* ---------- Clarify: a group chat that keeps scrolling ---------- */

const CHAT: { q: string; a: string; tag: string }[] = [
  { q: "/whistle BONK pumps soon", a: "I couldn't find a token and a price claim. Try: /whistle BONK above 0.00003 Friday 20:00 WIB", tag: "Rejected" },
  { q: "/whistle SOL above 250 Friday 20:00 WIB", a: "“Above $250” means at the deadline, or any time before it?", tag: "Question 1 of 1" },
  { q: "at the deadline, 20:00 WIB", a: "SOL above $250 at Fri 18 Dec, 13:00 UTC, from 3 pools. @rina takes the other side?", tag: "Rules ready" },
  { q: "/whistle SOL di atas 250 besok jam 9 malam", a: "Which time zone? WIB, WITA, WIT, UTC or SGT.", tag: "Question 1 of 2" },
];

function ChatPreview() {
  const rows = [...CHAT, ...CHAT];
  return (
    <div className="bento-fade-y absolute inset-0 overflow-hidden px-5 pt-4">
      <div className="flex flex-col gap-3.5" style={{ animation: "bento-scroll 30s linear infinite" }}>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-col gap-3.5">
            <p className="max-w-[86%] self-end rounded-[18px] rounded-br-md bg-[#2c2c2c] px-4 py-2.5 font-mono text-[13px] leading-5">{r.q}</p>
            <div className="max-w-[94%] rounded-[18px] rounded-bl-md bg-[#1e1e1e] px-4 py-3 ring-1 ring-white/[0.04]">
              <p className="text-[13.5px] leading-[1.45] text-white/85">{r.a}</p>
              <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-white/[0.06] py-1 pl-1 pr-2 text-[11.5px] text-white/60">
                <span className="grid size-4 place-items-center rounded bg-white/10 text-white/80">
                  <svg width="9" height="9" viewBox="0 0 64 64" fill="currentColor" aria-hidden>
                    <circle cx="25" cy="38" r="19" />
                    <rect x="24" y="15" width="34" height="14" rx="5" />
                  </svg>
                </span>
                {r.tag}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Settle: the engine reads the pools, then writes the verdict ---------- */

function TerminalPreview() {
  const step = (n: number) => ({ animation: `bento-t${n} 12s ease-out infinite both` });
  const num = "w-6 shrink-0 text-right text-white/30";
  const task = (name: string, kind: string, status: "done" | "running") => (
    <p className="flex items-center gap-2 whitespace-nowrap text-white/55">
      <span className="text-white/35">|</span>
      <span className="text-white/65">{name}</span>
      <span className="text-white/35">{kind}</span>
      <span className={`ml-auto ${status === "done" ? "text-[#7ee8a8]" : "text-[#7aa2ff]"}`}>[{status}]</span>
    </p>
  );
  return (
    <div className="absolute inset-0 overflow-hidden">
      <div className="flex items-center gap-2 border-b border-white/[0.05] px-5 py-3.5">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 whitespace-nowrap font-mono text-[12.5px] text-muted">whistle/settle</span>
        <span className="ml-auto h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-white/10 sm:w-24">
          <span className="block h-full origin-left rounded-full bg-white/90" style={{ animation: "bento-bar 12s ease-out infinite both" }} />
        </span>
      </div>
      <div className="font-mono text-[13px] leading-[22px]">
        <div style={step(1)} className="space-y-0.5 px-5 pt-3">
          {task("Fetch 3 pools", "ohlcv", "done")}
          {task("Drop thin candles", "check", "done")}
          {task("Pool spread 0.4%", "check", "done")}
        </div>
        <p style={step(2)} className="mt-3 px-5">
          <span className="text-[#9aa8ff]">◆</span> <span className="font-semibold">Verdict</span> <span className="text-[#7ee8a8]/90">challenge mx…9748</span>
        </p>
        <div style={step(2)} className="mt-1 flex gap-3 px-5 text-white/75">
          <span className={num}>1</span>
          <span>median: $251.84</span>
        </div>
        <div style={step(3)}>
          <div className="flex gap-3 bg-[#3b1e22] px-5 text-[#ff8da4]">
            <span className={num}>2</span>
            <span>- outcome: pending</span>
          </div>
          <div className="flex gap-3 bg-[#1e3b26] px-5 text-[#7ee8a8]">
            <span className={num}>3</span>
            <span>+ outcome: claim held</span>
          </div>
          <div className="flex gap-3 bg-[#1e3b26] px-5 text-[#7ee8a8]">
            <span className={num}>4</span>
            <span>+ decide: verdict hash</span>
          </div>
        </div>
        <p style={step(5)} className="whitespace-nowrap px-5 pt-3 text-white">
          <span className="text-[#6ee7b7]">✦</span> Full time. Proof page is public.
        </p>
        <div style={step(4)} className="mt-3 flex items-center gap-2 border-t border-white/[0.05] bg-white/[0.04] px-5 py-2.5 text-white/80">
          <span className="text-[#9aa8ff]">❯</span> Settle SOL above $250
        </div>
      </div>
    </div>
  );
}

/* ---------- Rules: the two ways "above" can count, swapping ---------- */

function RuleFace({ big, a, b, anim }: { big: string; a: string; b: string; anim: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center gap-3" style={{ animation: `${anim} 8s ease-in-out infinite` }}>
      <p className="font-mono text-[50px] font-light leading-[56px] tracking-tight">{big}</p>
      <div className="space-y-1 text-center text-[12.5px] text-muted">
        <p>{a}</p>
        <p>{b}</p>
      </div>
    </div>
  );
}

function RulesPreview({ cluster }: { cluster: string }) {
  const { slot } = useLiveSlot(cluster);
  return (
    <div className="absolute inset-0">
      <div className="absolute left-1/2 top-5 h-9 w-[220px] -translate-x-1/2 rounded-full bg-[#1f1f1f] p-[3px] ring-1 ring-white/[0.05]">
        <span className="block h-full w-1/2 rounded-full bg-[#383838] shadow-[0_1px_0_rgba(255,255,255,0.08)_inset]" style={{ animation: "bento-seg 8s ease-in-out infinite" }} />
        <span className="absolute inset-y-0 left-0 grid w-1/2 place-items-center text-[12.5px] font-medium">At deadline</span>
        <span className="absolute inset-y-0 right-0 grid w-1/2 place-items-center text-[12.5px] font-medium">Any time</span>
      </div>
      <div className="absolute inset-x-0 top-[78px] h-[120px]">
        <RuleFace big="> $250" a="Median of the pools, last 5 minutes" b="before the deadline" anim="bento-swap-a" />
        <RuleFace big="> $250" a="Any minute where the pools agree" b="from kick-off to the deadline" anim="bento-swap-b" />
      </div>
      <div className="absolute inset-x-6 top-[214px] flex items-center justify-between rounded-xl bg-[#1c1c1c] px-4 py-3 ring-1 ring-white/[0.04]">
        <span className="flex gap-1">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="slot-cell" style={{ ["--cycle" as string]: `${12 * SLOT_SECONDS}s`, ["--at" as string]: `${i * SLOT_SECONDS}s` }} />
          ))}
        </span>
        <span className="flex items-center gap-2 font-mono text-[12.5px] text-white/80">
          <span className="size-1.5 rounded-full bg-[#6ee7b7]" style={{ animation: "live-dot 1.6s ease-in-out infinite" }} />
          {slot === null ? "live" : `#${formatNum(slot)}`}
        </span>
      </div>
    </div>
  );
}

/* ---------- Data: what every verdict stands on ---------- */

type Src = { name: string; note: string; art: ReactNode };

const bar = (w: string, o = 0.2) => <span className="block h-1.5 rounded-full" style={{ width: w, background: `rgba(255,255,255,${o})` }} />;

const SOURCES: Src[] = [
  {
    name: "CoinGecko API",
    note: "Onchain OHLCV per pool",
    art: (
      <svg viewBox="0 0 200 90" className="size-full" aria-hidden>
        <polyline points="0,70 25,62 45,66 70,40 95,48 120,30 145,36 170,18 200,22" fill="none" stroke="#e8c27a" strokeWidth="2" />
        <polyline points="0,74 25,66 45,70 70,46 95,52 120,36 145,40 170,24 200,28" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.2" />
      </svg>
    ),
  },
  {
    name: "Pools, fixed at lock",
    note: "Up to 3 per token",
    art: (
      <div className="flex h-full flex-col justify-center gap-2 px-4">
        {["Raydium", "Orca", "Meteora"].map((p, i) => (
          <div key={p} className="flex items-center gap-2 text-[11px] text-white/75">
            <span className="w-14">{p}</span>
            {bar(`${80 - i * 18}%`, 0.35 - i * 0.07)}
          </div>
        ))}
      </div>
    ),
  },
  {
    name: "Solana program",
    note: "lock, decide, finalize",
    art: (
      <div className="flex h-full items-center justify-center gap-2 font-mono text-[11px]">
        {["lock", "decide", "final"].map((s, i) => (
          <span key={s} className={`rounded-lg px-2 py-1.5 ring-1 ${i === 2 ? "bg-[#e8c27a]/25 text-[#f3d9a4] ring-[#e8c27a]/40" : "bg-white/[0.06] text-white/75 ring-white/10"}`}>
            {s}
          </span>
        ))}
      </div>
    ),
  },
  {
    name: "Telegram bot",
    note: "Privacy mode, group commands",
    art: (
      <div className="flex h-full flex-col justify-center gap-2 px-4 text-[11px]">
        <span className="ml-auto rounded-xl rounded-br-sm bg-white/[0.12] px-2.5 py-1.5 font-mono">/whistle SOL above 250</span>
        <span className="w-fit rounded-xl rounded-bl-sm bg-white/[0.06] px-2.5 py-1.5 text-white/75">At the deadline, or any time?</span>
      </div>
    ),
  },
  {
    name: "Resolution API",
    note: "REST, MCP and x402",
    art: (
      <div className="flex h-full flex-col justify-center gap-1 px-4 font-mono text-[11px] text-white/75">
        <span>
          <span className="text-[#ff6b8b]">POST</span> /api/resolve
        </span>
        <span className="text-white/45">→ 402 payment required</span>
        <span className="text-[#7ee8a8]">→ 200 verdict + evidence</span>
      </div>
    ),
  },
  {
    name: "Proof pages",
    note: "Every number, re-checkable",
    art: (
      <div className="flex h-full flex-col justify-center gap-2 px-4">
        <span className="w-fit rounded-full bg-[#2fdba6]/20 px-2 py-0.5 text-[10.5px] text-[#7ee8c4]">Full time</span>
        {bar("90%", 0.3)}
        {bar("70%", 0.2)}
        {bar("50%", 0.14)}
      </div>
    ),
  },
];

function DataPreview() {
  const doubled = [...SOURCES, ...SOURCES];
  return (
    <div className="absolute inset-0">
      <div
        className="grain size-full overflow-hidden"
        style={{
          background:
            "radial-gradient(60% 90% at 14% 0%, rgba(214,170,98,0.6), transparent 62%), radial-gradient(55% 80% at 92% 100%, rgba(110,90,58,0.55), transparent 62%), linear-gradient(135deg,#54442c 0%,#2b2217 55%,#141210 100%)",
        }}
      >
        <div aria-hidden className="absolute -right-20 top-0 size-72 rounded-full bg-[#e8c27a]/20 blur-3xl" style={{ animation: "bento-bob 9s ease-in-out infinite" }} />
        <div className="bento-fade-x relative z-[2] h-[calc(100%-60px)] overflow-hidden pt-5">
          <div className="flex w-max items-start gap-3 px-3" style={{ animation: "bento-left 70s linear infinite" }}>
            {doubled.map(({ name, note, art }, i) => (
              <div
                key={i}
                className={`w-[220px] shrink-0 rounded-2xl bg-gradient-to-b from-white/[0.12] to-white/[0.04] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] ring-1 ring-white/[0.1] ${i % 2 ? "mt-5" : ""}`}
              >
                <div className="relative h-[150px] overflow-hidden rounded-xl bg-black/30 ring-1 ring-white/[0.06]">{art}</div>
                <p className="mt-3 px-1.5 text-[16px] font-medium leading-5">{name}</p>
                <p className="px-1.5 pb-1.5 pt-0.5 text-[12.5px] leading-5 text-white/60">{note}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Chain: devnet slots dropping in, one row per tick ---------- */

const ROW = 56;
const ROW_GAP = 10;
const SLOT_ROW = ROW + ROW_GAP;
const SHOWN = 6;
const STEP = 2; // slots per row: one row every 0.8 s keeps the drop readable
const AGE = ["now", ...Array.from({ length: SHOWN - 1 }, (_, i) => `${((i + 1) * STEP * SLOT_SECONDS).toFixed(1)}s ago`)];

/** The live slot, advanced locally between the RPC polls so the list keeps moving. */
function useSlotHead(cluster: string) {
  const { slot } = useLiveSlot(cluster);
  const [head, setHead] = useState<number | null>(null);
  const base = useRef<{ slot: number; at: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (slot !== null) base.current = { slot, at: Date.now() };
  }, [slot]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = () => {
      const b = base.current;
      if (!b) return;
      const s = b.slot + Math.floor((Date.now() - b.at) / (SLOT_SECONDS * 1000));
      setHead(s - (s % STEP));
    };
    const io = new IntersectionObserver(([e]) => {
      if (timer) clearInterval(timer);
      timer = null;
      if (e?.isIntersecting) {
        tick();
        timer = setInterval(tick, STEP * SLOT_SECONDS * 1000);
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) clearInterval(timer);
    };
  }, []);

  return { head, box };
}

function Cube({ hot }: { hot?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden className={hot ? "text-accent" : "text-white/55"}>
      <path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M4.3 7.6 12 12l7.7-4.4M12 12v9" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

function ChainPreview({ cluster }: { cluster: string }) {
  const { head, box } = useSlotHead(cluster);
  const slots = head === null ? [] : Array.from({ length: SHOWN }, (_, i) => head - i * STEP);
  return (
    <div ref={box} className="absolute inset-0">
      <div className="absolute left-5 top-5 z-10 flex items-center gap-2 rounded-full bg-white/[0.06] py-1.5 pl-3 pr-3.5 font-mono text-[12px] text-white/85 ring-1 ring-white/[0.08]">
        <span className="size-1.5 rounded-full bg-accent" style={{ animation: "live-dot 1.6s ease-in-out infinite", boxShadow: "0 0 8px rgba(47,219,166,0.7)" }} />
        Solana {cluster}
      </div>
      <div className="absolute right-5 top-5 z-10 rounded-full bg-white/[0.06] px-3.5 py-1.5 font-mono text-[12px] text-white/60 ring-1 ring-white/[0.08]">{SLOT_SECONDS}s slots</div>

      <div className="absolute inset-x-0 bottom-0 top-[68px] overflow-hidden px-5 pt-px">
        {slots.length === 0 && <p className="px-1 pt-4 font-mono text-[12px] text-muted">Waiting for the RPC…</p>}
        <div
          key={head ?? "idle"}
          className="relative flex flex-col"
          style={{ gap: ROW_GAP, animation: head === null ? undefined : `bento-drop 0.5s var(--ease-expo) both`, ["--slot" as string]: `${SLOT_ROW}px` }}
        >
          {slots.length > 0 && <span aria-hidden className="absolute bottom-0 top-3 w-px bg-gradient-to-b from-accent/60 via-white/15 to-transparent" style={{ left: 34 }} />}
          {slots.map((h, i) => (
            <div
              key={h}
              className={`relative flex items-center gap-3 rounded-2xl px-4 ring-1 ${i === 0 ? "bg-[#17231f] ring-accent/30" : "bg-[#1b1b1b] ring-white/[0.06]"}`}
              style={{ height: ROW, ...(i === 0 ? { animation: "bento-pop 0.5s var(--ease-expo) both" } : { opacity: 1 - i * 0.12 }) }}
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${i === 0 ? "bg-accent/15" : "bg-white/[0.06]"}`}>
                <Cube hot={i === 0} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[14.5px] tracking-tight text-white">#{formatNum(h)}</span>
                <span className="block text-[12px] text-muted">{i === 0 ? "Latest slot" : "Slot"}</span>
              </span>
              <span className={`font-mono text-[12px] ${i === 0 ? "text-accent" : "text-white/40"}`}>{AGE[i]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Bento({ cluster, explorer, rulesHref }: { cluster: string; explorer: string; rulesHref: string }) {
  return (
    <Container tight>
      <div className="grid gap-3 pb-12 pt-4 sm:pb-20 lg:grid-cols-3">
        <Reveal>
          <Card href="#clarify" label="Clarify" example>
            <ChatPreview />
          </Card>
        </Reveal>
        <Reveal delay={80}>
          <Card href="#settle" label="Settle" example>
            <TerminalPreview />
          </Card>
        </Reveal>
        <Reveal delay={160}>
          <Card href={rulesHref} label="Rules">
            <RulesPreview cluster={cluster} />
          </Card>
        </Reveal>
        <Reveal delay={60} className="lg:col-span-2">
          <Card href="#built" label="Data">
            <DataPreview />
          </Card>
        </Reveal>
        <Reveal delay={140}>
          <Card href={explorer} label="Chain">
            <ChainPreview cluster={cluster} />
          </Card>
        </Reveal>
      </div>
    </Container>
  );
}
