"use client";

import { useInView } from "./hooks";
import Mascot, { type Mood } from "./Mascot";
import Reveal from "./Reveal";
import { Arrow, Container, Eyebrow, Pill } from "./ui";

const POOLS: [string, number][] = [
  ["Pool 1 · SOL/USDC", 0.92],
  ["Pool 2 · SOL/USDC", 0.74],
  ["Pool 3 · SOL/USDT", 0.48],
];

function IllustrationClaim() {
  return (
    <div className="rounded-xl bg-[#101010] p-4 font-mono text-[12.5px] leading-6 ring-1 ring-white/[0.06]">
      <p className="text-muted">you, in the group</p>
      <p className="caret">/whistle SOL above 250 Fri 20:00 WIB</p>
    </div>
  );
}

function IllustrationRead() {
  const [ref, seen] = useInView<HTMLDivElement>();
  return (
    <div ref={ref} className="space-y-3 rounded-xl bg-[#101010] p-4 font-mono text-[12px] ring-1 ring-white/[0.06]">
      {POOLS.map(([name, score], i) => (
        <div key={name}>
          <div className="mb-1.5 flex justify-between text-white/80">
            <span>{name}</span>
            <span className="text-muted">example</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-accent transition-[width] duration-[900ms] ease-[var(--ease-expo)]"
              style={{ width: seen ? `${score * 100}%` : "0%", transitionDelay: `${i * 140}ms` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function IllustrationVerdict() {
  const c = "rounded bg-accent/15 px-1 text-[10.5px] text-accent";
  return (
    <div className="rounded-xl bg-[#101010] p-4 font-mono text-[12.5px] leading-6 ring-1 ring-white/[0.06]">
      <p>
        1. Rules locked <span className={c}>tx</span>
      </p>
      <p>
        2. 3 pools agree <span className={c}>3 hashes</span>
      </p>
      <p>
        3. Claim held <span className={c}>tx</span>
      </p>
    </div>
  );
}

const STEPS = [
  { n: "01", mood: "hello" as Mood, title: "Make a claim", line: "Type a price call in your Telegram group, the way you would say it.", art: <IllustrationClaim /> },
  { n: "02", mood: "thinking" as Mood, title: "Whistle reads the pools", line: "It fixes the pools at kick-off and reads them from CoinGecko onchain data at the deadline.", art: <IllustrationRead /> },
  { n: "03", mood: "done" as Mood, title: "Get a verdict you can check", line: "Winner or no contest, a proof page with every number, and both hashes on Solana.", art: <IllustrationVerdict /> },
];

export default function HowItWorks({ bot }: { bot: string }) {
  return (
    <Container id="how" className="hairline-t">
      <Reveal>
        <Eyebrow>How it works</Eyebrow>
        <h2 className="max-w-[18ch] text-[clamp(2rem,4.4vw,3rem)] font-medium leading-[1.05] tracking-[-0.02em]">From a chat message to full time, in three steps.</h2>
      </Reveal>
      <div className="mt-14 grid md:grid-cols-3">
        {STEPS.map((s, i) => (
          <Reveal
            key={s.n}
            delay={i * 90}
            className={`flex flex-col py-8 md:px-8 md:py-2 ${i > 0 ? "border-t border-line md:border-l md:border-t-0" : "md:pl-0"} ${i === 2 ? "md:pr-0" : ""}`}
          >
            <div className="flex items-center gap-3">
              <Mascot mood={s.mood} size={56} className="text-white" />
              <span className="font-mono text-[13px] text-accent">{s.n}</span>
              {i < STEPS.length - 1 && <span aria-hidden className="hidden h-px flex-1 border-t border-dashed border-accent/40 md:block" />}
            </div>
            <h3 className="mt-6 text-[22px] font-medium leading-7 tracking-[-0.01em]">{s.title}</h3>
            <p className="mt-2 text-[15px] leading-6 text-muted">{s.line}</p>
            <div className="mt-8">{s.art}</div>
          </Reveal>
        ))}
      </div>
      <div className="mt-12">
        <Pill href={bot} external>
          Try it in a group <Arrow />
        </Pill>
      </div>
    </Container>
  );
}
