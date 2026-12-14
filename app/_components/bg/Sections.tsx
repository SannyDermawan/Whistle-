import Link from "next/link";
import type { ReactNode } from "react";
import Mascot from "./Mascot";
import Reveal from "./Reveal";
import { Arrow, Check, Container, Eyebrow, External, Pill, SectionHead } from "./ui";
import Faq from "./Faq";

export { Faq };

/* ---------- Recent calls (BOTGuide's tips strip): real challenges from the database ---------- */

export type RecentRow = { id: string; token: string; claim: string; label: string; tone: "win" | "wait" | "red" };

const TONE_CLS = { win: "bg-accent/15 text-accent", wait: "bg-[#f5c518]/15 text-[#f5c518]", red: "bg-[#ff6b5e]/15 text-[#ff8a7a]" } as const;

export function Recent({ rows, windowMin, disputeMin }: { rows: RecentRow[]; windowMin: number; disputeMin: number }) {
  const steps: [string, string][] = [
    ["Kick-off", "The rules hash goes on Solana when someone takes the other side."],
    ["Full time", `The median of the fixed pools over the last ${windowMin} minutes decides.`],
    ["VAR window", `${disputeMin} minutes to dispute, then the verdict is final.`],
  ];
  return (
    <Container id="recent" className="hairline-t">
      <div className="grid grid-cols-1 gap-12 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16">
        <div>
          <Eyebrow>On the record</Eyebrow>
          <h2 className="text-[clamp(1.8rem,3.2vw,2.4rem)] font-medium leading-[1.1] tracking-[-0.02em]">Recent calls</h2>
          <p className="mt-4 max-w-[30rem] text-[18px] leading-7 text-white/90">Every challenge gets a public proof page. These are the latest, straight from the database.</p>
          <ol className="mt-8 space-y-5">
            {steps.map(([t, d], i) => (
              <li key={t} className="flex gap-4">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.07] font-mono text-[12px] text-white/80">{i + 1}</span>
                <span>
                  <span className="block text-[15px] font-medium">{t}</span>
                  <span className="mt-0.5 block text-[14px] leading-6 text-muted">{d}</span>
                </span>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap gap-3">
            <Pill href="/status">
              Live status <Arrow />
            </Pill>
          </div>
        </div>

        <Reveal className="min-w-0">
          {rows.length === 0 ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-3xl bg-card px-6 py-10 text-center ring-1 ring-white/[0.06]">
              <Mascot mood="hello" size={56} className="text-white" />
              <p className="mt-4 text-[16px] font-medium">No calls yet</p>
              <p className="mt-1 text-[14px] text-muted">The first challenge will show here.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {rows.map((r, i) => (
                <li key={r.id} style={{ animation: `pop 300ms var(--ease-expo) ${i * 50}ms both` }}>
                  <Link
                    href={`/c/${r.id}`}
                    className="group flex items-center gap-4 rounded-2xl bg-card px-5 py-4 text-white no-underline ring-1 ring-white/[0.06] transition-colors duration-200 hover:bg-card-hi hover:text-white"
                  >
                    <span className="grid h-9 min-w-12 shrink-0 place-items-center rounded-xl bg-white/[0.06] px-2 font-mono text-[12.5px]">{r.token}</span>
                    <span className="min-w-0 flex-1 truncate text-[14.5px] text-white/85">{r.claim}</span>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] ${TONE_CLS[r.tone]}`}>{r.label}</span>
                    <Arrow className="shrink-0 text-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-white" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Reveal>
      </div>
    </Container>
  );
}

/* ---------- Built on (BOTGuide's ecosystem grid) ---------- */

type Tool = { name: string; href: string; note: string; tag: string; tone: string; art: ReactNode };

const frame =
  "relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#111] ring-1 ring-white/[0.07] transition-[background-color,box-shadow,transform] duration-300 ease-out group-hover:-translate-y-1 group-hover:bg-[#151515] group-hover:ring-white/[0.14] group-hover:shadow-[0_24px_50px_-28px_rgb(var(--tone)/0.5)]";
const artBox = "absolute inset-0 flex flex-col justify-center gap-2 p-5";
const chip = "rounded-lg bg-white/[0.045] ring-1 ring-white/[0.07]";

export function Built({ explorer, repo }: { explorer: string; repo: string }) {
  const tools: Tool[] = [
    {
      name: "CoinGecko API",
      href: "https://www.coingecko.com/en/api",
      note: "Onchain OHLCV, the price data behind every verdict",
      tag: "Data",
      tone: "140 200 75",
      art: (
        <div className={artBox}>
          <svg viewBox="0 0 220 90" className="w-full" aria-hidden>
            <polyline points="0,72 30,64 50,68 80,40 110,50 140,30 170,36 200,16 220,20" fill="none" stroke="rgb(140 200 75)" strokeWidth="2" />
            <line x1="0" x2="220" y1="44" y2="44" stroke="rgba(255,255,255,0.25)" strokeDasharray="4 4" />
          </svg>
          <p className="font-mono text-[11px] text-white/55">/onchain/networks/solana/pools/…/ohlcv</p>
        </div>
      ),
    },
    {
      name: "GeckoTerminal pools",
      href: "https://www.geckoterminal.com/solana/pools",
      note: "Up to three pools per token, fixed at kick-off",
      tag: "Data",
      tone: "94 200 220",
      art: (
        <div className={artBox}>
          {[86, 64, 42].map((w, i) => (
            <div key={w} className={`${chip} flex items-center gap-2 px-3 py-2 text-[11.5px]`}>
              <span className="w-12 text-white/70">Pool {i + 1}</span>
              <span className="h-1.5 rounded-full bg-[rgb(var(--tone))]" style={{ width: `${w}%`, opacity: 1 - i * 0.25 }} />
            </div>
          ))}
        </div>
      ),
    },
    {
      name: "Solana program",
      href: explorer,
      note: "Holds the rules and verdict hashes on devnet",
      tag: "Chain",
      tone: "167 139 250",
      art: (
        <div className={`${artBox} font-mono text-[12px]`}>
          {["lock_challenge", "decide", "finalize"].map((s, i) => (
            <div key={s} className={`${chip} flex items-center justify-between px-3 py-2`}>
              <span className="text-white/80">{s}</span>
              <span className={i === 2 ? "text-[rgb(var(--tone))]" : "text-white/35"}>{i === 2 ? "final" : "✓"}</span>
            </div>
          ))}
        </div>
      ),
    },
    {
      name: "Source and rulebook",
      href: repo,
      note: "MIT licensed, with the full rules and the evaluation",
      tag: "Open",
      tone: "255 255 255",
      art: (
        <div className={`${artBox} font-mono text-[11.5px] leading-5 text-white/70`}>
          <p className="tok-c"># docs/RULES.md</p>
          <p>window_min: 5</p>
          <p>min_valid_pools: 2</p>
          <p>max_pool_spread_pct: 5</p>
        </div>
      ),
    },
  ];
  return (
    <Container id="built" className="hairline-t">
      <SectionHead eyebrow="Built on" title="What every verdict stands on" />
      <div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {tools.map((t, i) => (
          <Reveal key={t.name} delay={i * 70}>
            <a href={t.href} target="_blank" rel="noopener noreferrer" className="group block text-white no-underline hover:text-white">
              <div className={frame} style={{ ["--tone" as string]: t.tone }}>
                <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-44 rounded-full bg-[rgb(var(--tone)/0.14)] blur-3xl transition-opacity duration-300 group-hover:bg-[rgb(var(--tone)/0.26)]" />
                {t.art}
              </div>
              <p className="mt-4 text-[12.5px] text-muted">
                {t.tag} · {t.note}
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[16px] font-medium tracking-[-0.01em]">
                {t.name}
                <span className="text-muted transition-[transform,color] duration-200 group-hover:translate-x-0.5 group-hover:text-[rgb(var(--tone))]" style={{ ["--tone" as string]: t.tone }}>
                  ›
                </span>
              </p>
            </a>
          </Reveal>
        ))}
      </div>
    </Container>
  );
}

/* ---------- Get started / Pricing: BOTGuide's two-card layout ---------- */

function Card({ art, title, lead, items, cta, price, example }: { art: ReactNode; title: string; lead: string; items: string[]; cta?: ReactNode; price?: string; example?: boolean }) {
  return (
    <div className="group flex h-full flex-col rounded-3xl bg-card p-4 ring-1 ring-white/[0.06] transition-[box-shadow,background-color] duration-300 hover:bg-[#191919] hover:ring-white/[0.12] sm:p-5">
      <div className="relative h-[176px] overflow-hidden rounded-2xl bg-[#101010] ring-1 ring-white/[0.05]">
        <div aria-hidden className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        {art}
        {example && <span className="absolute right-3 top-3 font-mono text-[10px] text-white/35">Example</span>}
      </div>
      <div className="flex flex-1 flex-col px-3 pb-3 pt-6 sm:px-4">
        <h3 className="text-[24px] font-medium leading-8 tracking-[-0.01em]">{title}</h3>
        {price && <p className="mt-1 font-mono text-[15px] text-accent">{price}</p>}
        <p className="mt-1.5 text-[15px] leading-6 text-white/70">{lead}</p>
        <ul className={`mt-6 grid gap-2.5 sm:grid-cols-2 ${price ? "lg:grid-cols-1" : ""}`}>
          {items.map((i) => (
            <li key={i} className="flex items-center gap-3 rounded-xl bg-white/[0.035] px-3.5 py-3 text-[14px] leading-5 text-white/85 ring-1 ring-white/[0.05] transition-colors duration-200 hover:bg-white/[0.07]">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white/80">
                <Check />
              </span>
              {i}
            </li>
          ))}
        </ul>
        {cta && <div className="mt-auto pt-7">{cta}</div>}
      </div>
    </div>
  );
}

function ArtGroup() {
  return (
    <div className="absolute inset-0 flex items-center gap-4 px-6">
      <span className="shrink-0 text-white transition-transform duration-500 ease-out group-hover:-rotate-6 group-hover:scale-105">
        <Mascot mood="done" size={64} />
      </span>
      <div className="min-w-0 flex-1 space-y-2 text-[12.5px] leading-5">
        <p className="ml-auto w-fit max-w-full rounded-2xl rounded-br-md bg-white/[0.11] px-3.5 py-2 font-mono text-white/90">/whistle SOL above 250 Fri</p>
        <p className="w-fit max-w-full rounded-2xl rounded-bl-md bg-white/[0.05] px-3.5 py-2 text-white/75">
          Full time: claim held
          <span className="mx-0.5 ml-1.5 inline-grid h-[18px] place-items-center rounded bg-accent/15 px-1 font-mono text-[10.5px] text-accent">proof</span>
        </p>
      </div>
    </div>
  );
}

function ArtApi() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-5">
      <span className="text-white transition-transform duration-500 ease-out group-hover:-translate-y-1 group-hover:rotate-3">
        <Mascot mood="thinking" size={60} />
      </span>
      <div className="flex flex-wrap justify-center gap-2">
        {["REST", "MCP", "x402"].map((c, i) => (
          <span
            key={c}
            className="rounded-full bg-white/[0.07] px-3.5 py-1.5 font-mono text-[12.5px] text-white/80 ring-1 ring-white/[0.08] transition-transform duration-500 ease-out group-hover:-translate-y-0.5"
            style={{ transitionDelay: `${i * 45}ms` }}
          >
            {c}
          </span>
        ))}
      </div>
    </div>
  );
}

function ArtContest() {
  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-2 px-6 text-[12.5px]">
      {[
        ["@rina", "251.50", true],
        ["@budi", "248.00", false],
        ["@sari", "262.10", false],
      ].map(([u, g, top], i) => (
        <div key={u as string} className={`flex items-center justify-between rounded-xl px-3.5 py-2 ring-1 ${top ? "bg-accent/10 ring-accent/30" : "bg-white/[0.04] ring-white/[0.06]"}`} style={{ opacity: 1 - i * 0.2 }}>
          <span>{u}</span>
          <span className="font-mono text-white/70">{g}</span>
        </div>
      ))}
    </div>
  );
}

export function GetStarted({ bot }: { bot: string }) {
  return (
    <Container className="hairline-t">
      <SectionHead eyebrow="Get started" title="Choose how to get started" />
      <div className="mt-12 grid gap-6 md:grid-cols-2">
        <Reveal>
          <Card
            art={<ArtGroup />}
            example
            title="Referee your group"
            lead="Add Whistle to a Telegram group and make the first call."
            items={["Exact rules from one sentence", "Free weekly points", "League table with /board", "A proof page for every call"]}
            cta={
              <Pill href={bot} full external>
                Add to Telegram
              </Pill>
            }
          />
        </Reveal>
        <Reveal delay={90}>
          <Card
            art={<ArtApi />}
            title="Build on the referee"
            lead="Settle price claims from your app or agent."
            items={["Resolution API", "MCP tools for agents", "Pay per verdict with x402", "Evidence you can re-hash"]}
            cta={
              <Pill href="/docs" tone="outline" full>
                Read the API docs
              </Pill>
            }
          />
        </Reveal>
      </div>
    </Container>
  );
}

export function Pricing() {
  return (
    <Container id="pricing" className="hairline-t">
      <SectionHead eyebrow="Business model" title="Free for players. Paid by the people who run things.">
        Players never pay and never win money. Groups, projects and API users pay for the tools around the referee.
      </SectionHead>
      <div className="mt-12 grid gap-6 lg:grid-cols-3">
        <Reveal>
          <Card
            art={<ArtGroup />}
            example
            title="Groups"
            price="Free · Pro $9/mo"
            lead="Challenges with free weekly points. Pro adds custom rules, seasons and exports."
            items={["Unlimited challenges", "100 free points a week", "Seasons (Pro)", "CSV export (Pro)"]}
          />
        </Reveal>
        <Reveal delay={80}>
          <Card
            art={<ArtContest />}
            example
            title="Contests"
            price="from $49"
            lead="A project runs a prediction contest. The prize sits in a Solana escrow until the verdict is final."
            items={["Entry is free", "Organizer funds the escrow", "Paid only after a final verdict", "No contest refunds the organizer"]}
          />
        </Reveal>
        <Reveal delay={160}>
          <Card
            art={<ArtApi />}
            title="API and MCP"
            price="$0.02 / verdict"
            lead="Apps and agents settle claims with evidence, paying per call with x402 in USDC."
            items={["500 verdicts a month free", "No account needed", "Every CoinGecko call listed", "Same engine as the bot"]}
          />
        </Reveal>
      </div>
      <p className="mt-8 text-[13px] text-muted">
        Planned pricing: billing is not live during the hackathon, and x402 runs on devnet.{" "}
        <Link href="/pricing" className="text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white">
          Details →
        </Link>
      </p>
    </Container>
  );
}

/* ---------- closing call to action ---------- */

export function Closer({ bot, cluster }: { bot: string; cluster: string }) {
  return (
    <Container className="hairline-t">
      <Reveal className="relative isolate overflow-hidden rounded-[28px] px-6 py-16 text-center sm:py-20">
        {/* .grain sets its own position, so the absolute box wraps it */}
        <div aria-hidden className="absolute inset-0 -z-10">
        <div
          className="grain size-full"
          style={{
            background:
              "radial-gradient(60% 90% at 14% 0%, rgba(214,170,98,0.45), transparent 62%), radial-gradient(55% 80% at 92% 100%, rgba(110,90,58,0.5), transparent 62%), linear-gradient(135deg,#3c3020 0%,#211a12 55%,#121010 100%)",
          }}
        />
        </div>
        <Mascot mood="hello" size={64} className="mx-auto text-white" />
        <h2 className="mx-auto mt-6 max-w-[20ch] text-[clamp(2rem,4.4vw,3rem)] font-medium leading-[1.05] tracking-[-0.02em]">Put a referee in your group.</h2>
        <p className="mx-auto mt-4 max-w-md text-[17px] leading-7 text-white/80">Add Whistle, make a claim, and let the data call it.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Pill href={bot} external>
            Add to Telegram <Arrow />
          </Pill>
          <Pill href="/docs" tone="dark">
            Use the API
          </Pill>
        </div>
        <p className="mt-6 font-mono text-[12px] text-white/55">
          Solana {cluster} · free points · no money changes hands{" "}
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener noreferrer" className="text-white/70 no-underline hover:text-white">
            · data by CoinGecko <External className="inline" />
          </a>
        </p>
      </Reveal>
    </Container>
  );
}
