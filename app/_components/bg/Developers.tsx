"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { copyText, highlight } from "./highlight";
import { formatNum, useLiveSlot } from "./hooks";
import Reveal from "./Reveal";
import { Container, Eyebrow, Pill, Window } from "./ui";

type Tab = { id: string; file: string; code: string; hl: number };

/** The four ways in. `hl` is the line a developer looks for first. */
const TABS: Tab[] = [
  {
    id: "Telegram",
    file: "your group",
    hl: 1,
    code: `# add the bot to a group, then:
/whistle SOL above 250 Friday 20:00 WIB
/tz WIB          # the group's time zone
/board           # league table, free points
/guess 251.5     # a free guess in a contest`,
  },
  {
    id: "REST",
    file: "POST /api/resolve",
    hl: 0,
    code: `curl -X POST $WHISTLE_URL/api/resolve \\
  -H 'content-type: application/json' \\
  -d '{ "token": "BONK", "kind": "above_at",
        "threshold": "0.00003",
        "deadline_utc": "2026-12-12T13:00:00Z" }'
# verdict, numbers, explanation and evidence hashes`,
  },
  {
    id: "MCP",
    file: "mcp.json",
    hl: 5,
    code: `{
  "mcpServers": {
    "whistle": {
      "command": "npx",
      "args": ["tsx", "src/mcp/server.ts"],
      "cwd": "/path/to/Whistle"
    }
  }
}
// tools: resolve, get_verdict, rules`,
  },
  {
    id: "x402",
    file: "pay per verdict",
    hl: 2,
    code: `POST /api/resolve            -> 402 + PAYMENT-REQUIRED
# sign one USDC TransferChecked (devnet), memo = hash of the body
POST /api/resolve
  PAYMENT-SIGNATURE: <signed tx>  -> 200 + verdict
                                     PAYMENT-RESPONSE: <settled tx>`,
  },
];

export default function Developers({ cluster, programId }: { cluster: string; programId: string }) {
  const [tabId, setTabId] = useState("REST");
  const tab = TABS.find((t) => t.id === tabId) ?? TABS[1]!;
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const { slot } = useLiveSlot(cluster);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);

  // the highlight behind the active tab slides to it
  useLayoutEffect(() => {
    const place = () => {
      const el = tabRefs.current[TABS.findIndex((t) => t.id === tabId)];
      if (el) setPill({ x: el.offsetLeft, w: el.offsetWidth });
    };
    place();
    void document.fonts?.ready.then(place);
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [tabId]);

  const copy = async () => {
    const ok = await copyText(tab.code);
    setCopied(ok ? "ok" : "fail");
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <Container id="developers" className="hairline-t">
      <div className="grid items-center gap-14 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <Reveal className="min-w-0">
          <Eyebrow>For developers and agents</Eyebrow>
          <h2 className="text-[clamp(2.2rem,5vw,3.5rem)] font-medium leading-[1.03] tracking-[-0.025em]">
            One referee.
            <br />
            Wherever you need it.
          </h2>
          <p className="mt-6 max-w-md text-[17px] leading-7 text-white/80">
            The same engine settles group challenges, REST calls and MCP tools. Agents pay per verdict with x402.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Pill href="/docs">Read the API docs</Pill>
            <Pill href="/pricing" tone="dark">
              Pricing
            </Pill>
          </div>
          <dl className="mt-12 flex flex-wrap gap-x-9 gap-y-6 text-[13px]">
            <div>
              <dt className="font-mono text-[20px] font-medium tracking-tight text-white sm:text-[22px]" translate="no">
                {programId.slice(0, 4)}…{programId.slice(-4)}
              </dt>
              <dd className="mt-1 text-muted">program</dd>
            </div>
            <div>
              <dt className="font-mono text-[20px] font-medium tracking-tight text-white sm:text-[22px]">{cluster}</dt>
              <dd className="mt-1 text-muted">network</dd>
            </div>
            <div>
              <dt className="font-mono text-[20px] font-medium tracking-tight text-white sm:text-[22px]">{slot === null ? "—" : `#${formatNum(slot)}`}</dt>
              <dd className="mt-1 text-muted">live slot</dd>
            </div>
          </dl>
        </Reveal>

        <Reveal className="min-w-0" delay={140}>
          <div
            className="grain relative overflow-hidden rounded-[28px] p-6 sm:p-10"
            style={{ background: "radial-gradient(90% 80% at 100% 0%, #6e5a3a 0%, transparent 60%), radial-gradient(80% 90% at 0% 100%, #2c2418 0%, transparent 65%), #141210" }}
          >
            <Window
              title={
                <span key={tab.id} className="inline-block animate-[fade_320ms_ease-out_both]">
                  {tab.file}
                </span>
              }
              className="relative z-[2] shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)]"
              right={
                <button type="button" onClick={copy} className="flex items-center gap-1.5 rounded-md px-2 py-1 text-[12px] text-muted transition-colors hover:text-white">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden>
                    <rect x="4.5" y="4.5" width="7" height="7" rx="1.5" stroke="currentColor" />
                    <path d="M9.5 4.5v-1A1.5 1.5 0 0 0 8 2H3.5A1.5 1.5 0 0 0 2 3.5V8a1.5 1.5 0 0 0 1.5 1.5h1" stroke="currentColor" />
                  </svg>
                  <span aria-live="polite">{copied === "ok" ? "Copied" : copied === "fail" ? "Copy failed" : "Copy"}</span>
                </button>
              }
            >
              <pre key={tab.id} id="way-in-panel" role="tabpanel" aria-label={tab.id} tabIndex={0} className="min-h-[280px] overflow-x-auto pb-6 pt-2 font-mono text-[12.5px] font-normal leading-6 text-white/85">
                <code className="block">
                  {tab.code.split("\n").map((line, i) => (
                    <span
                      key={i}
                      className={`block min-h-6 whitespace-pre px-5 ${i === tab.hl ? "bg-white/[0.07] shadow-[inset_2px_0_0_rgba(255,255,255,0.45)]" : ""}`}
                      style={{ animation: `line-in 320ms var(--ease-expo) ${i * 40}ms both` }}
                    >
                      {highlight(line)}
                    </span>
                  ))}
                </code>
              </pre>
            </Window>
          </div>
          <div role="tablist" aria-label="Way in" className="relative mt-5 flex flex-wrap gap-1">
            {pill && (
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-full bg-pill transition-[transform,width] duration-[450ms] ease-[var(--ease-expo)]"
                style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
              />
            )}
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                role="tab"
                aria-selected={tab.id === t.id}
                aria-controls="way-in-panel"
                tabIndex={tab.id === t.id ? 0 : -1}
                onKeyDown={(e) => {
                  const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                  if (!step) return;
                  e.preventDefault();
                  const next = (i + step + TABS.length) % TABS.length;
                  setTabId(TABS[next]!.id);
                  tabRefs.current[next]?.focus();
                }}
                type="button"
                onClick={() => setTabId(t.id)}
                className={`relative rounded-full px-3.5 py-1.5 text-[14px] transition-colors duration-200 ${tab.id === t.id ? "text-white" : "text-[#7d8187] hover:text-white"}`}
              >
                {t.id}
              </button>
            ))}
          </div>
        </Reveal>
      </div>
    </Container>
  );
}
