"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { CLAIM_EVENT } from "./Hero";
import Reveal from "./Reveal";
import { Check, Container, SectionHead } from "./ui";
import { DemoPanel, TONE, type DemoId, type RealVerdict } from "./demos";

type Feature = { id: DemoId; title: string; lead: string; bullets: string[]; icon: ReactNode };

const stroke = { stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;

function features(r: { windowMin: number; disputeMin: number; maxPools: number; tolerancePct: number }): Feature[] {
  return [
    {
      id: "claim",
      title: "Claim",
      lead: "Type a price call the way you would in the group. English or Bahasa Indonesia, any Solana token on CoinGecko.",
      bullets: ["Above, below, percent change or one token beating another", "Deadlines in WIB, WITA, WIT, SGT or UTC", "Vague calls are turned down, never guessed"],
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4 4v-4h-.5A1.5 1.5 0 0 1 4 14.5v-9Z" {...stroke} />
        </svg>
      ),
    },
    {
      id: "clarify",
      title: "Clarify",
      lead: "Whistle asks until the rules are exact: which token, which time zone, and when the price has to be there.",
      bullets: ["Rule parser first, a language model only for what it can't read", "One question at a time, with buttons", "The draft rules are shown before anyone takes the other side"],
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <circle cx="12" cy="12" r="9" {...stroke} />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01" {...stroke} />
        </svg>
      ),
    },
    {
      id: "lock",
      title: "Lock",
      lead: "When someone takes the other side, the hash of the rules goes on Solana. Nobody, including Whistle, can change them after kick-off.",
      bullets: [`Up to ${r.maxPools} pools chosen and fixed at lock`, "Rules hash written by the Whistle program", "Anyone can recompute it from the proof page"],
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <rect x="5" y="10.5" width="14" height="10" rx="2" {...stroke} />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" {...stroke} />
        </svg>
      ),
    },
    {
      id: "settle",
      title: "Settle",
      lead: `At the deadline Whistle reads the fixed pools from CoinGecko onchain data and takes the median of the last ${r.windowMin} minutes.`,
      bullets: ["Deterministic code decides, not the language model", "Thin, stale or disagreeing pools end in no contest", "Every response hashed into the evidence log"],
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <path d="M4 19h16M7 16V9M12 16V5M17 16v-4" {...stroke} />
        </svg>
      ),
    },
    {
      id: "var",
      title: "VAR review",
      lead: `The losing side has ${r.disputeMin} minutes to dispute. Whistle checks a second CoinGecko source at the deadline.`,
      bullets: [`Sources within ${r.tolerancePct}%: the call stands`, "Further apart: no contest, nobody wins", "A call can be voided, never flipped"],
      icon: (
        <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
          <rect x="3" y="5" width="18" height="12" rx="2" {...stroke} />
          <path d="M8 21h8M12 17v4M10 9l4 2-4 2V9Z" {...stroke} />
        </svg>
      ),
    },
  ];
}

type Topic = { t: string; d: string; q: string };
const TOPICS: Topic[] = [
  { t: "Above a price", d: "The median at the deadline is over the line", q: "SOL above 250 Friday 20:00 WIB" },
  { t: "Below a price", d: "Same rule, the other direction", q: "BONK below 0.00002 Sunday 21:00 WIB" },
  { t: "Any time before", d: "One minute over the line is enough", q: "SOL hits 300 any time before Friday 20:00 WIB" },
  { t: "Percent change", d: "Up or down from the price at kick-off", q: "JUP up 10% by Sunday 21:00 WIB" },
  { t: "Outperforms", d: "One token beats another over the same window", q: "WIF outperforms BONK by Sunday 23:59 UTC" },
  { t: "Bahasa Indonesia", d: "Di atas, di bawah, besok, jam 9 malam", q: "SOL di atas 250 besok jam 9 malam" },
  { t: "Relative deadlines", d: "In 2 hours, in 3 days", q: "BONK above 0.00003 in 2 hours" },
  { t: "Other time zones", d: "WIB, WITA, WIT, SGT and UTC", q: "JUP above 1 Friday 20:00 SGT" },
  { t: "Vague calls", d: "No price or no deadline: Whistle says no", q: "BONK pumps soon" },
];

/** Drops a sentence into the hero claim box and scrolls up to it. */
function tryClaim(q: string) {
  window.dispatchEvent(new CustomEvent(CLAIM_EVENT, { detail: q }));
  document.getElementById("try")?.scrollIntoView({ behavior: "smooth", block: "center" });
}

export default function Showcase({ real, rules }: { real: RealVerdict; rules: { windowMin: number; disputeMin: number; maxPools: number; tolerancePct: number } }) {
  const FEATURES = features(rules);
  const [active, setActive] = useState<DemoId>("claim");
  const refs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(e.target.getAttribute("data-feature") as DemoId);
        }
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    Object.values(refs.current).forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <>
      <Container id="product" className="hairline-t">
        <p className="mb-10 text-[13px] text-muted lg:mb-0">Product</p>
        <div className="lg:grid lg:grid-cols-[1fr_1.3fr] lg:gap-16">
          <div>
            {FEATURES.map((f, n) => (
              <div
                key={f.id}
                id={f.id}
                data-feature={f.id}
                ref={(el) => {
                  refs.current[f.id] = el;
                }}
                style={{ ["--tone" as string]: TONE[f.id], borderColor: active === f.id ? `rgb(${TONE[f.id]})` : undefined }}
                className={`my-6 scroll-mt-28 border-l-2 border-white/10 py-4 pl-6 transition-[opacity,border-color] duration-500 lg:my-0 lg:py-9 ${active === f.id ? "lg:opacity-100" : "lg:opacity-30"}`}
              >
                <p className="mb-3 font-mono text-[12px] tracking-wide text-[rgb(var(--tone))]">
                  {String(n + 1).padStart(2, "0")} / {String(FEATURES.length).padStart(2, "0")}
                </p>
                <div className="flex items-center gap-3">
                  <span className="text-[rgb(var(--tone))]">{f.icon}</span>
                  <h2 className="text-[30px] font-medium leading-9 tracking-[-0.01em]">{f.title}</h2>
                </div>
                <p className="mt-4 max-w-[30rem] text-[18px] leading-7 text-white/90">{f.lead}</p>
                <ul className="mt-6 space-y-3">
                  {f.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-3 text-[15px] leading-6 text-white/85">
                      <Check className="mt-1 shrink-0 text-[rgb(var(--tone)/0.8)]" />
                      {b}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 lg:hidden">
                  <DemoPanel id={f.id} play={active === f.id} real={real} />
                </div>
              </div>
            ))}
          </div>
          <div className="relative hidden lg:block">
            <div className="sticky top-[calc(50vh-250px)]">
              <div key={active} className="panel-in">
                <DemoPanel id={active} play real={real} />
              </div>
            </div>
          </div>
        </div>
      </Container>

      <Container className="hairline-t">
        <SectionHead eyebrow="Claims" title="What Whistle can referee">
          Every kind of call the rule parser understands. Pick one to run it through the parser in the box at the top.
        </SectionHead>
        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {TOPICS.map((i, n) => (
            <Reveal key={i.t} delay={(n % 3) * 60} className="bg-bg">
              <button
                type="button"
                onClick={() => tryClaim(i.q)}
                className="group flex h-full w-full items-start justify-between gap-4 px-7 py-8 text-left transition-colors duration-150 hover:bg-white/[0.035]"
              >
                <span>
                  <span className="block text-[17px] font-medium text-white">{i.t}</span>
                  <span className="mt-2 block text-[15px] leading-6 text-muted">{i.d}</span>
                  <span className="mt-3 block font-mono text-[12.5px] text-white/50">{i.q}</span>
                </span>
                <span aria-hidden className="mt-0.5 text-[18px] text-white/30 transition-[transform,color] duration-150 group-hover:translate-x-1 group-hover:text-white">
                  →
                </span>
              </button>
            </Reveal>
          ))}
        </div>
      </Container>
    </>
  );
}
