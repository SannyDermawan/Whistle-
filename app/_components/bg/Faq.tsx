"use client";

import { useState } from "react";
import Reveal from "./Reveal";
import { Container, SectionHead } from "./ui";

const FAQ: [string, string][] = [
  [
    "Does any money change hands?",
    "No. Players use free weekly points. Nobody pays to join a challenge and nothing is paid out between members. Paid plans are for groups, projects and API users, never for players.",
  ],
  [
    "Does the AI decide who wins?",
    "No. A language model only helps read the sentence and write the explanation. The verdict comes from deterministic code over CoinGecko pool data, and every number in the explanation is checked against the numbers the code produced.",
  ],
  [
    "What if the price data is bad or thin?",
    "Then the call is no contest. Too few pools, pools that disagree, missing candles or a dispute that finds a second source far off all end in no contest. Whistle never guesses a winner.",
  ],
  [
    "Why put anything on Solana?",
    "So nobody, including Whistle, can change the rules after someone takes the other side. The rules hash is written at kick-off and the verdict hash at full time. Anyone can recompute both from the proof page.",
  ],
  ["What does Whistle store about me?", "Your Telegram ID, your username and the text of your challenges. Nothing else."],
  ["Can I use it outside Telegram?", "Yes. The Resolution API and the MCP server settle the same kinds of claims for apps and agents, with the evidence attached."],
];

export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <Container id="faq" className="hairline-t">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
        <SectionHead eyebrow="FAQ" title="Common questions" />
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a], i) => {
            const isOpen = open === i;
            return (
              <Reveal key={q} delay={i * 60}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-6 py-5 text-left text-[17px] font-medium tracking-[-0.01em]"
                  >
                    {q}
                    <span
                      aria-hidden
                      className={`grid size-7 shrink-0 place-items-center rounded-full bg-pill text-[16px] leading-none transition-transform duration-200 ${isOpen ? "rotate-45" : ""}`}
                    >
                      +
                    </span>
                  </button>
                </h3>
                <div
                  id={`faq-${i}`}
                  role="region"
                  className={`grid transition-[grid-template-rows] duration-300 ease-[var(--ease-panel)] ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                >
                  <div className="overflow-hidden">
                    <p
                      className={`max-w-[40rem] pb-6 text-[15px] leading-7 text-white/75 transition-[opacity,transform] duration-300 ease-[var(--ease-panel)] ${isOpen ? "translate-y-0 opacity-100 delay-100" : "-translate-y-1 opacity-0"}`}
                    >
                      {a}
                    </p>
                  </div>
                </div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </Container>
  );
}
