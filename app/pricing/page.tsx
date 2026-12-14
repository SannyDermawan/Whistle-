import type { Metadata } from "next";
import { botLink } from "../_components/links";
import Reveal from "../_components/bg/Reveal";
import { Arrow, Check, Container, Eyebrow, Pill, SectionHead } from "../_components/bg/ui";

export const metadata: Metadata = { title: "Pricing" };

const PLANS: { name: string; price: string; unit?: string; items: string[] }[] = [
  {
    name: "Group",
    price: "Free",
    items: ["Unlimited challenges between members", "100 free points per member per week", "Leaderboard, proof pages, one dispute per verdict"],
  },
  {
    name: "Group Pro",
    price: "$9",
    unit: "/ month",
    items: ["Seasons and season leaderboards", "Admin-set point budgets and challenge templates", "CSV export, custom time zone and language"],
  },
  {
    name: "Community contest",
    price: "$49",
    unit: "/ contest",
    items: ["Members guess a price; entry is free", "Organizer funds the prize into a Solana escrow", "Escrow pays only after a final verdict; no contest refunds the organizer"],
  },
  {
    name: "Resolution API & MCP",
    price: "$0.02",
    unit: "/ verdict",
    items: [
      "POST /api/resolve and an MCP server for agents",
      "Verdict, every number and every CoinGecko call",
      "First 500 verdicts a month free",
      "Agents pay per call with x402 (USDC on Solana), no account needed",
    ],
  },
];

const WHY: [string, string][] = [
  ["Cost per verdict is small and known", "One verdict is about 4 to 8 CoinGecko calls and at most one short LLM call for the sentence, capped by a daily budget."],
  ["Contests already happen", "Token communities settle them by hand from screenshots. An escrow that only releases on a published verdict removes the “trust the admin” step."],
  ["Agents need referees too", "Prediction bots and agent-to-agent agreements need a neutral party that shows its work."],
];

export default function Pricing() {
  return (
    <>
      <Container>
        <Eyebrow>Business model</Eyebrow>
        <h1 className="max-w-[18ch] text-[clamp(2.2rem,5vw,3.5rem)] font-medium leading-[1.03] tracking-[-0.025em]">Players never pay. Organizers and builders do.</h1>
        <p className="mt-6 max-w-xl text-[17px] leading-7 text-white/80">
          Whistle is free inside a group. Revenue comes from three places that already spend money on trust: community contests with real prizes, apps and agents that need a neutral
          verdict, and groups that want more than the basics.
        </p>
        <p className="mt-6 text-[14px] text-[#f5c518]">Planned pricing. Billing is not live during the hackathon; everything below is free to try.</p>
        <div className="mt-12 grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <div key={p.name} className="bg-bg px-7 py-8 transition-colors duration-150 hover:bg-[#111]">
              <h2 className="text-[17px] font-medium tracking-normal">{p.name}</h2>
              <p className="mt-5 font-mono text-[40px] font-light leading-none tracking-[-0.04em]">
                {p.price}
                {p.unit && <span className="ml-2 text-[14px] tracking-normal text-muted">{p.unit}</span>}
              </p>
              <ul className="mt-8 space-y-3">
                {p.items.map((i) => (
                  <li key={i} className="flex items-start gap-3 text-[14.5px] leading-6 text-white/85">
                    <Check className="mt-1.5 shrink-0 text-accent" />
                    {i}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Pill href={botLink()} external>
            Add to Telegram <Arrow />
          </Pill>
          <Pill href="/docs" tone="dark">
            Read the API docs
          </Pill>
        </div>
      </Container>
      <Container className="hairline-t">
        <SectionHead eyebrow="Why it works" title="Why this holds up" />
        <div className="mt-12 grid md:grid-cols-3">
          {WHY.map(([t, d], i) => (
            <Reveal key={t} delay={i * 90} className={`py-8 md:px-8 md:py-2 ${i > 0 ? "border-t border-line md:border-l md:border-t-0" : "md:pl-0"}`}>
              <h3 className="text-[20px] font-medium leading-7 tracking-[-0.01em]">{t}</h3>
              <p className="mt-2 text-[15px] leading-6 text-muted">{d}</p>
            </Reveal>
          ))}
        </div>
      </Container>
    </>
  );
}
