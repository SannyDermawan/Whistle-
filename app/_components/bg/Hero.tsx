"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Draft, QuestionKey } from "@/src/agent/draft";
import { formatNum, SLOT_SECONDS, useLiveSlot, useReducedMotion } from "./hooks";
import { Arrow, Check, External, Pill } from "./ui";

const LINE_1 = ["Every", "price", "call,"];
const LINE_2 = ["settled", "from", "onchain", "data."];
const ROTATE = ["settled", "refereed", "judged", "verified"];

export const SAMPLES = [
  "BONK above 0.00003 Friday 20:00 WIB",
  "SOL di atas 250 besok jam 9 malam",
  "JUP up 10% by Sunday 21:00 WIB",
  "WIF outperforms BONK by Sunday 23:59 UTC",
  "BONK pumps soon",
];

/** Lets other sections (the claim-type grid) drop a sentence into the hero box. */
export const CLAIM_EVENT = "whistle:claim";

const icon = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const CHIPS: { label: string; text: string; color: string; icon: React.ReactNode }[] = [
  { label: "SOL above 250 tomorrow", text: "SOL di atas 250 besok jam 9 malam", color: "#5ec8ff", icon: <path d="M4 17 10 11l4 4 6-8M15 7h5v5" {...icon} /> },
  { label: "WIF beats BONK", text: "WIF outperforms BONK by Sunday 23:59 UTC", color: "#7ab2ff", icon: <path d="M7 20V10M12 20V4M17 20v-7" {...icon} /> },
  { label: "BONK pumps soon", text: "BONK pumps soon", color: "#ff8a7a", icon: <path d="M12 8v5M12 16.5v.5M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" {...icon} /> },
];

/* ---------- the claim box: the bot's own rule parser, running in the browser ---------- */

const KIND: Record<string, string> = { above: "Above a price", below: "Below a price", pct_change: "Percent change", outperform: "Outperforms" };
const REF_TZ = "Asia/Jakarta";

// Question texts follow src/agent/service.ts (not imported: that module touches the database).
function question(k: QuestionKey, d: Draft): { q: string; opts: string[] } {
  switch (k) {
    case "token":
      return { q: `Which ${d.token} do you mean?`, opts: ["the bot lists the matches"] };
    case "tz":
      return { q: "Which time zone?", opts: ["WIB", "WITA", "WIT", "UTC", "SGT"] };
    case "time":
      return { q: `What time on ${d.date}?`, opts: ["09:00", "12:00", "17:00", "20:00", "23:59"] };
    case "date":
      return { q: "When exactly is the deadline?", opts: ["Fri 20:00", "Sun 23:59", "in 7 days"] };
    case "mode":
      return { q: `"${d.kind === "above" ? "Above" : "Below"} $${d.threshold}" means:`, opts: ["At the deadline", "Any time before the deadline"] };
  }
}

function claimOf(d: Draft): string {
  if (!d.token) return "—";
  if (d.kind === "above" || d.kind === "below") return `${d.token} ${d.kind} $${d.threshold ?? "?"}`;
  if (d.kind === "pct_change") return `${d.token} ${Number(d.pct) < 0 ? "down" : "up"} ${String(d.pct ?? "?").replace("-", "")}%`;
  if (d.kind === "outperform") return `${d.token} beats ${d.other_token ?? "?"}`;
  return d.token;
}

const fmtUtc = (iso: string) => iso.slice(0, 16).replace("T", " ") + " UTC";

type Mods = { draft: typeof import("@/src/agent/draft"); time: typeof import("@/src/agent/time") };

function useParser(text: string | null) {
  const [mod, setMod] = useState<Mods | null>(null);
  const [now, setNow] = useState<number | null>(null);
  // the parser (and zod) load after first paint, so they stay out of the initial bundle
  useEffect(() => {
    let live = true;
    Promise.all([import("@/src/agent/draft"), import("@/src/agent/time")]).then(([draft, time]) => {
      if (!live) return;
      setMod({ draft, time });
      setNow(Date.now());
    });
    return () => {
      live = false;
    };
  }, []);
  return useMemo(() => {
    if (now === null || !mod || !text?.trim()) return null;
    const { ruleParse, evaluateWithDeadline, draftDeadline } = mod.draft;
    const d = ruleParse(text, now, REF_TZ);
    const ev = evaluateWithDeadline(d, { nowMs: now, groupTz: null, tokenFound: true, tokenAmbiguous: false, otherTokenFound: true, minLeadMin: 10, maxDurationDays: 30 });
    const dl = !ev.reject && !ev.missing.some((k) => k === "date" || k === "time" || k === "tz") ? draftDeadline(d, now, null) : null;
    const tz = d.tz ? (mod.time.normalizeTz(d.tz) ?? d.tz) : null;
    return { d, ev, dl, tz };
  }, [text, now, mod]);
}

/** Types example claims into the placeholder while the box is idle. */
function useTypingPlaceholder(idle: boolean) {
  const reduced = useReducedMotion();
  const [text, setText] = useState<string>(SAMPLES[0]!);

  useEffect(() => {
    if (!idle || reduced) return;
    let i = 0;
    let n = SAMPLES[0]!.length;
    let dir: 1 | -1 = -1;
    let id: ReturnType<typeof setTimeout>;
    const step = () => {
      const full = SAMPLES[i]!;
      n += dir;
      setText(full.slice(0, n));
      if (dir === 1 && n >= full.length) {
        dir = -1;
        id = setTimeout(step, 1900);
      } else if (dir === -1 && n <= 0) {
        dir = 1;
        i = (i + 1) % SAMPLES.length;
        id = setTimeout(step, 350);
      } else {
        id = setTimeout(step, dir === 1 ? 42 : 16);
      }
    };
    id = setTimeout(step, 1800);
    return () => {
      clearTimeout(id);
      setText(SAMPLES[0]!);
    };
  }, [idle, reduced]);

  return idle && !reduced ? text : SAMPLES[0]!;
}

function Result({ text }: { text: string }) {
  const res = useParser(text);
  if (!res) {
    return (
      <div className="flex items-center gap-2 px-1 py-6 text-[13px] text-muted">
        <span className="size-3 animate-[spin_0.9s_linear_infinite] rounded-full border-2 border-white/20 border-t-white/70" />
        Reading the claim…
      </div>
    );
  }
  const ready = !res.ev.reject && res.ev.missing.length === 0;
  const tone = res.ev.reject ? "255 107 94" : ready ? "47 219 166" : "245 197 24";
  const status = res.ev.reject ? "Can't referee this" : ready ? "Ready to lock" : `${res.ev.missing.length} question${res.ev.missing.length > 1 ? "s" : ""} first`;
  const rows: [string, string][] = [
    ["Claim", claimOf(res.d)],
    ["Type", (res.d.kind && KIND[res.d.kind]) || "—"],
    ["Deadline", res.dl ? fmtUtc(res.dl.iso) : res.d.relative_minutes ? `in ${res.d.relative_minutes} min` : res.d.date ? `${res.d.date}${res.d.time ? " " + res.d.time : ""}` : "—"],
    ["Time zone", res.tz ?? "—"],
  ];
  return (
    <div className="grid gap-3 text-left sm:grid-cols-[1.05fr_1fr]" style={{ ["--tone" as string]: tone }}>
      <div className="rounded-2xl bg-[#101010] p-4 ring-1 ring-white/[0.07]">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted">Draft rules</span>
          <span className="rounded-full bg-[rgb(var(--tone)/0.14)] px-2.5 py-0.5 text-[11px] text-[rgb(var(--tone))]">{status}</span>
        </div>
        <dl className="mt-3 divide-y divide-white/[0.06]">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-2 text-[13px]">
              <dt className="text-muted">{k}</dt>
              <dd className="truncate font-mono text-[12.5px]">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="flex flex-col justify-between rounded-2xl bg-[#101010] p-4 ring-1 ring-white/[0.07]">
        <div className="text-[14px] leading-6 text-white/90">
          <p className="mb-1.5 flex items-center gap-2 text-[12px] text-muted">
            <span className="size-1.5 rounded-full bg-[rgb(var(--tone))]" />
            {res.ev.reject ? "Whistle" : ready ? "Whistle" : "Whistle asks"}
          </p>
          {res.ev.reject ? (
            <p>{res.ev.reject}</p>
          ) : ready ? (
            <p className="flex gap-2">
              <Check className="mt-1.5 shrink-0 text-[rgb(var(--tone))]" />
              Rules are exact. Once someone takes the other side, the rules hash goes on Solana.
            </p>
          ) : (
            (() => {
              const qq = question(res.ev.missing[0]!, res.d);
              return (
                <>
                  <p>{qq.q}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {qq.opts.map((o, i) => (
                      <span key={o} className={`rounded-full px-2.5 py-1 text-[12px] ${i === 0 ? "bg-[rgb(var(--tone))] text-[#0a0a0a]" : "bg-[#262626] text-white/80"}`}>
                        {o}
                      </span>
                    ))}
                  </div>
                  {res.ev.missing.length > 1 && <p className="mt-2 text-[12px] text-muted">then {res.ev.missing.slice(1).join(", ")}</p>}
                </>
              );
            })()
          )}
        </div>
        <p className="mt-4 text-[11.5px] leading-5 text-muted">The bot&apos;s own rule parser, in your browser. No language model, nothing sent.</p>
      </div>
    </div>
  );
}

function ClaimBox() {
  const [value, setValue] = useState("");
  const [asked, setAsked] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const placeholder = useTypingPlaceholder(!focused && value === "");

  const send = (q: string) => {
    const text = q.trim().slice(0, 160);
    if (!text) return;
    setValue(text);
    setAsked(text);
  };

  useEffect(() => {
    const on = (e: Event) => {
      const t = (e as CustomEvent<string>).detail;
      if (typeof t === "string") send(t);
    };
    window.addEventListener(CLAIM_EVENT, on);
    return () => window.removeEventListener(CLAIM_EVENT, on);
  }, []);

  return (
    <div id="try" className="enter mx-auto mt-[clamp(1.5rem,6vh,3.75rem)] w-full max-w-[720px] scroll-mt-28" style={{ ["--d" as string]: "342ms" }}>
      <div className="relative">
        {/* a slow band of cool light runs around the box: faint at rest, bright while typing */}
        {[0, 1].map((k) => (
          <div
            key={k}
            aria-hidden
            className={`pointer-events-none absolute -inset-px overflow-hidden rounded-[23px] transition-opacity duration-500 ${k ? "blur-xl" : ""} ${focused ? (k ? "opacity-40" : "opacity-100") : k ? "opacity-0" : "opacity-40"}`}
          >
            <div
              className="h-full w-[600%]"
              style={{
                backgroundImage: "linear-gradient(100deg, #38bdf8, #6ee7b7, #60a5fa, #38bdf8)",
                backgroundSize: "50% 100%",
                animation: k && !focused ? undefined : "ring-flow 6s linear infinite",
              }}
            />
          </div>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(value);
          }}
          className="relative flex items-end gap-3 rounded-[22px] bg-card p-2 pl-5 shadow-[0_20px_60px_-30px_rgba(0,0,0,0.8)]"
        >
          <span aria-hidden className="hidden self-center font-mono text-[13px] text-accent sm:block">
            /whistle
          </span>
          <label htmlFor="hero-claim" className="sr-only">
            Type a price claim the way you would in a group chat
          </label>
          <textarea
            id="hero-claim"
            ref={ref}
            rows={1}
            value={value}
            maxLength={160}
            placeholder={placeholder}
            spellCheck={false}
            onChange={(e) => setValue(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(value);
              }
            }}
            className="max-h-32 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[16px] leading-[22px] text-white outline-none placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap placeholder:text-muted"
          />
          <button
            type="submit"
            aria-label="Read this claim"
            disabled={!value.trim()}
            className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-[#0a0a0a] transition-opacity duration-150 disabled:opacity-30"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
      </div>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {CHIPS.map((c) => (
          <button
            key={c.label}
            type="button"
            onClick={() => send(c.text)}
            className="group flex items-center gap-2 rounded-full bg-pill/70 py-2 pl-3 pr-4 text-[13px] text-white/80 transition-colors duration-150 hover:bg-pill hover:text-white"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden className="transition-transform duration-200 group-hover:scale-110" style={{ color: c.color }}>
              {c.icon}
            </svg>
            {c.label}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {asked && (
          <div key={asked} className="panel-in mt-5">
            <Result text={asked} />
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- headline ---------- */

/** One word of the headline: rises in, then catches a sweep of light. */
function Word({ children, i, shine = true }: { children: React.ReactNode; i: number; shine?: boolean }) {
  const delay = 40 + i * 45;
  return (
    <span
      className={`relative inline-block ${shine ? "word-shine" : ""}`}
      style={{ animation: `rise 650ms var(--ease-soft) ${delay}ms backwards${shine ? `, shine 5s ease-in-out ${6000 + i * 110}ms infinite` : ""}` }}
    >
      {children}
    </span>
  );
}

/** The verb in the headline: swaps between what Whistle does to a call, resizing smoothly so the line never jumps. */
function RotatingVerb() {
  const reduced = useReducedMotion();
  const [idx, setIdx] = useState(0);
  const [prev, setPrev] = useState<number | null>(null);
  const [widths, setWidths] = useState<number[]>([]);
  const probes = useRef<(HTMLSpanElement | null)[]>([]);
  const current = useRef(0);

  useEffect(() => {
    const measure = () => setWidths(probes.current.map((el) => el?.getBoundingClientRect().width ?? 0));
    measure();
    void document.fonts?.ready.then(measure);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const t = setInterval(() => {
      setPrev(current.current);
      current.current = (current.current + 1) % ROTATE.length;
      setIdx(current.current);
    }, 2600);
    return () => clearInterval(t);
  }, [reduced]);

  const width = widths[idx];
  return (
    <span className="relative -mb-[0.14em] inline-block overflow-hidden pb-[0.14em] align-bottom text-white" style={{ width: width ? `${width}px` : undefined, transition: "width 450ms var(--ease-expo)" }}>
      <span key={idx} className="inline-block whitespace-nowrap" style={{ animation: prev === null ? undefined : "verb-in 420ms var(--ease-expo) 150ms both" }}>
        {ROTATE[idx]}
      </span>
      {prev !== null && (
        <span key={`p${prev}-${idx}`} aria-hidden className="absolute left-0 top-0 whitespace-nowrap" style={{ animation: "verb-out 170ms cubic-bezier(0.4, 0, 1, 1) both" }}>
          {ROTATE[prev]}
        </span>
      )}
      <span aria-hidden className="pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap">
        {ROTATE.map((w, k) => (
          <span
            key={w}
            ref={(el) => {
              probes.current[k] = el;
            }}
            className="absolute left-0 top-0 whitespace-nowrap"
          >
            {w}
          </span>
        ))}
      </span>
    </span>
  );
}

/* ---------- light streak ---------- */

type Stroke = { left: string; top: string; width: string; angle: number; thick: number; faint: number; peak: number; dur: number; delay: number };
const STROKES: Stroke[] = [
  { left: "-20%", top: "58%", width: "140%", angle: -22, thick: 2, faint: 0.14, peak: 1, dur: 9, delay: 1.2 },
  { left: "22%", top: "86%", width: "70%", angle: -22, thick: 1, faint: 0.08, peak: 0.6, dur: 12, delay: 5 },
];

/** The bright point sits in the middle of a strip three times as wide, so moving the strip runs it end to end. */
function Runner({ s, height, blur }: { s: Stroke; height: number; blur?: boolean }) {
  return (
    <div
      className="absolute left-0 w-[300%]"
      style={{
        height,
        top: (s.thick - height) / 2,
        filter: blur ? "blur(9px)" : undefined,
        opacity: blur ? 0.7 : undefined,
        backgroundImage: `linear-gradient(90deg, rgba(125,211,252,0) 44%, rgba(165,226,255,${s.peak}) 50%, rgba(125,211,252,0) 56%)`,
        animation: `streak-run ${s.dur}s cubic-bezier(0.4, 0, 0.2, 1) ${s.delay}s infinite backwards`,
      }}
    />
  );
}

/** Slanted strokes of light across the hero. A faint line is always there; a bright point runs along it now and then. */
function HeroStreak() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {STROKES.map((s, i) => (
        <div
          key={i}
          className="absolute"
          style={{
            left: s.left,
            top: s.top,
            width: s.width,
            height: s.thick,
            transform: `rotate(${s.angle}deg)`,
            backgroundImage: `linear-gradient(90deg, transparent 8%, rgba(125,211,252,${s.faint}) 50%, transparent 92%)`,
          }}
        >
          <Runner s={s} height={s.thick * 7} blur />
          <Runner s={s} height={s.thick} />
        </div>
      ))}
      <div className="absolute inset-0" style={{ background: "radial-gradient(75% 70% at 50% 45%, transparent 55%, rgba(0,0,0,0.6) 100%)" }} />
    </div>
  );
}

/* ---------- slot pulse ---------- */

const CELLS = 16;

/** A strip that lights one cell per Solana slot, with the live slot of the cluster Whistle writes to. */
function SlotPulse({ cluster }: { cluster: string }) {
  const { slot } = useLiveSlot(cluster);
  const cycle = CELLS * SLOT_SECONDS;
  return (
    <div className="mx-auto mt-[clamp(1.25rem,5vh,3rem)] flex items-center justify-center gap-4 text-[12.5px] text-muted">
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: CELLS }, (_, i) => (
          <span key={i} className={`slot-cell ${i > 9 ? "hidden sm:block" : ""}`} style={{ ["--cycle" as string]: `${cycle}s`, ["--at" as string]: `${i * SLOT_SECONDS}s` }} />
        ))}
      </div>
      <span className="flex items-center gap-2 whitespace-nowrap font-mono">
        <span aria-hidden className="size-1.5 rounded-full bg-[#6ee7b7]" style={{ animation: "live-dot 1.6s ease-in-out infinite", boxShadow: "0 0 8px rgba(110,231,183,0.7)" }} />
        {slot === null ? `Solana ${cluster}` : `${cluster} slot #${formatNum(slot)}`}
      </span>
    </div>
  );
}

export default function Hero({ bot, cluster, settled, proofHref }: { bot: string; cluster: string; settled: number; proofHref: string }) {
  const reduced = useReducedMotion();
  const section = useRef<HTMLElement>(null);

  // As the page scrolls away from the hero, the light drifts down and the text lifts and fades.
  useEffect(() => {
    const el = section.current;
    if (!el || reduced) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const p = Math.min(1, Math.max(0, window.scrollY / (el.offsetHeight * 0.8)));
      el.style.setProperty("--hs", p.toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reduced]);

  return (
    <section ref={section} className="relative isolate -mt-16 flex min-h-dvh flex-col justify-center overflow-hidden px-4 pb-8 pt-24 lg:px-6">
      <div className="absolute inset-0 -z-10" style={{ transform: "translateY(calc(var(--hs, 0) * 90px))", willChange: "transform" }}>
        <HeroStreak />
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[620px]"
        style={{ background: "radial-gradient(60% 60% at 50% 0%, rgba(255,255,255,0.05), transparent 70%)" }}
      />
      <div className="mx-auto w-full max-w-[1280px] text-center" style={{ opacity: "calc(1 - var(--hs, 0) * 0.85)", transform: "translateY(calc(var(--hs, 0) * -36px))" }}>
        <a
          href={proofHref}
          className="enter inline-flex items-center gap-3 rounded-full bg-white/[0.03] py-1.5 pl-1.5 pr-4 text-[13px] text-white no-underline ring-1 ring-white/10 transition-colors hover:bg-white/[0.06] hover:text-white"
          style={{ ["--d" as string]: "144ms", animationDuration: "320ms" }}
        >
          <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[12px] font-medium text-accent">Live</span>
          <span>
            On Solana {cluster} · {settled} {settled === 1 ? "call" : "calls"} settled
          </span>
          <Arrow className="text-muted" />
        </a>

        <h1 className="mx-auto mt-[clamp(1.25rem,4vh,2.5rem)] text-[clamp(2rem,min(7.4vw,10vh),5.5rem)] font-[650] leading-[1.06] tracking-[-0.028em] [text-rendering:geometricPrecision]">
          <span className="block">
            {LINE_1.map((w, i) => (
              <span key={w}>
                <Word i={i}>{w}</Word>{" "}
              </span>
            ))}
          </span>
          <span className="block">
            {LINE_2.map((w, i) => (
              <span key={w}>
                {w === "settled" ? (
                  <Word i={LINE_1.length + i} shine={false}>
                    <RotatingVerb />
                  </Word>
                ) : (
                  <Word i={LINE_1.length + i}>{w}</Word>
                )}
                {i < LINE_2.length - 1 ? " " : ""}
              </span>
            ))}
          </span>
        </h1>

        <p className="enter-text mx-auto mt-[clamp(1rem,3.5vh,2.25rem)] max-w-[36rem] text-[18px] leading-7 text-white/80" style={{ ["--d" as string]: "261ms", animationDuration: "380ms" }}>
          An AI referee for Telegram groups. Exact rules, locked on Solana, settled from CoinGecko pool data.
        </p>

        <div className="enter mt-[clamp(1rem,4vh,2.5rem)] flex flex-wrap justify-center gap-3" style={{ ["--d" as string]: "315ms", animationDuration: "380ms" }}>
          <Pill href={bot} external>
            Add to Telegram <Arrow />
          </Pill>
          <Pill href={proofHref} tone="dark">
            See a real proof page
          </Pill>
        </div>

        <ClaimBox />
        <SlotPulse cluster={cluster} />
        <p className="mt-3 text-[11.5px] text-muted">
          Free points only · data by{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-white/70 no-underline hover:text-white">
            CoinGecko API <External className="inline" />
          </a>
        </p>
      </div>
    </section>
  );
}
