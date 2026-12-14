"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useClock } from "./hooks";
import { Arrow, Check, Window } from "./ui";

export type DemoId = "claim" | "clarify" | "lock" | "settle" | "var";

/** The latest real verdict from the database, for the Settle panel. Null when there is none yet. */
export type RealVerdict = {
  claim: string;
  href: string;
  rows: [string, string][];
  outcome: string;
  tone: "win" | "red";
} | null;

export const DEMO_END: Record<DemoId, number> = {
  claim: 8200,
  clarify: 5600,
  lock: 6600,
  settle: 1200,
  var: 5400,
};

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

/** One muted colour per feature: it tints the panel glow, the badge and the key element inside. */
export const TONE: Record<DemoId, string> = {
  claim: "110 168 255",
  clarify: "240 205 120",
  lock: "167 139 250",
  settle: "47 219 166",
  var: "240 140 170",
};

function Frame({
  id,
  title,
  badge,
  composer,
  withComposer,
  children,
}: {
  id: DemoId;
  title: string;
  badge: string;
  composer?: string;
  withComposer?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-[380px] flex-col overflow-hidden rounded-3xl bg-card ring-1 ring-white/[0.06]" style={{ ["--tone" as string]: TONE[id] }}>
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-[rgb(var(--tone)/0.13)] blur-3xl" />
      <div className="relative flex items-center justify-between px-5 pt-4 text-[12px]">
        <span className="flex items-center gap-2 text-white/70">
          <span className="size-1.5 rounded-full bg-[rgb(var(--tone))]" />
          {title}
        </span>
        <span className="rounded-full bg-[rgb(var(--tone)/0.12)] px-2.5 py-0.5 text-[11px] text-[rgb(var(--tone))]">{badge}</span>
      </div>
      <div className={`relative min-h-0 flex-1 px-5 pt-4 ${withComposer ? "overflow-hidden" : ""}`}>{children}</div>
      {withComposer ? (
        <div className="relative m-3 flex items-center gap-3 rounded-2xl bg-[#1e1e1e] py-2.5 pl-4 pr-2.5">
          <span className="text-white/65">+</span>
          <span className={`min-w-0 flex-1 truncate font-mono text-[13.5px] ${composer ? "text-white" : "text-white/65"}`}>{composer ?? "Message the group…"}</span>
          <span className="grid size-8 place-items-center rounded-full bg-white text-[#0a0a0a]">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden>
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
        </div>
      ) : (
        <div className="h-5" />
      )}
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <p className="mt-3 text-center text-[12px] text-white/65">{children}</p>;
}

function Cite({ n, active }: { n: number; active?: boolean }) {
  return (
    <span
      className={`mx-0.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded px-1 align-baseline font-mono text-[10.5px] transition-colors duration-200 ${active ? "bg-[rgb(var(--tone))] text-[#0a0a0a]" : "bg-[rgb(var(--tone)/0.16)] text-[rgb(var(--tone))]"}`}
    >
      {n}
    </span>
  );
}

const Spinner = () => <span className="size-3 animate-[spin_0.9s_linear_infinite] rounded-full border-2 border-white/20 border-t-white/70" />;

/* ---------- Claim ---------- */

const PROMPT = "/whistle SOL above 250 Friday 20:00 WIB";
const ANSWER = "Found SOL on CoinGecko [1] and 3 pools to read it from [2]. Deadline Fri 18 Dec, 13:00 UTC. One question before the rules are exact.";

function renderToken(tok: string, i: number) {
  const m = tok.match(/^\[(\d)\](.*)$/);
  if (m)
    return (
      <span key={i}>
        <Cite n={Number(m[1])} />
        {m[2]}{" "}
      </span>
    );
  if (/^(\$\d|13:00)/.test(tok))
    return (
      <span key={i}>
        <span className="rounded bg-white/[0.07] px-1 font-mono text-[12.5px]">{tok.replace(/[.,]$/, "")}</span>
        {/[.,]$/.test(tok) ? tok.slice(-1) : ""}{" "}
      </span>
    );
  return <span key={i}>{tok} </span>;
}

function ClaimDemo({ play }: { play: boolean }) {
  const t = useClock(play, DEMO_END.claim);
  const typed = Math.floor(clamp((t - 700) / (PROMPT.length * 40)) * PROMPT.length);
  const sentAt = 700 + PROMPT.length * 40 + 400;
  const sent = t >= sentAt;
  const searching = t >= sentAt + 300 && t < sentAt + 1300;
  const answerAt = sentAt + 1300;
  const tokens = ANSWER.split(" ");
  const shown = t < answerAt ? 0 : Math.min(tokens.length, Math.floor((t - answerAt) / 55) + 1);
  const done = shown >= tokens.length;
  const composer = sent ? undefined : typed > 0 ? PROMPT.slice(0, typed) : undefined;

  return (
    <Frame id="claim" title="Claim" badge="Example" withComposer composer={composer}>
      <div className="flex h-full flex-col justify-end gap-3 pb-3">
        {sent && <div className="pop-in ml-auto max-w-[85%] rounded-2xl bg-[#2a2a2a] px-4 py-2.5 font-mono text-[13px]">{PROMPT}</div>}
        {searching && (
          <div className="pop-in flex items-center gap-2 text-[12.5px] text-white/65">
            <Spinner />
            Looking up SOL on CoinGecko…
          </div>
        )}
        {shown > 0 && (
          <div className="text-[14px] leading-[1.65] text-white/90">
            <div className="mb-2 text-[12px] text-white/65">Whistle</div>
            {tokens.slice(0, shown).map(renderToken)}
            {!done && <span className="caret" />}
            {done && (
              <div className="pop-in mt-3 flex flex-wrap gap-2">
                <span className="rounded-full bg-[#262626] px-3 py-1 text-[12px]">
                  <Cite n={1} /> Token · CoinGecko
                </span>
                <span className="rounded-full bg-[#262626] px-3 py-1 text-[12px]">
                  <Cite n={2} /> Pools · GeckoTerminal
                </span>
                <span className="rounded-full border border-white/15 px-3 py-1 text-[12px] text-white/70">At the deadline, or any time?</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Frame>
  );
}

/* ---------- Clarify ---------- */

function ClarifyDemo({ play }: { play: boolean }) {
  const t = useClock(play, DEMO_END.clarify);
  const picked = t >= 1200;
  const sweep = clamp((t - 1900) / 900);
  const ready = t >= 3200;
  return (
    <Frame id="clarify" title="Clarify" badge="Example">
      <div className="flex flex-col gap-4 pb-2">
        <div className="rounded-2xl bg-[#101010] p-4 ring-1 ring-white/[0.07]">
          <p className="text-[12px] text-white/65">Whistle asks</p>
          <p className="mt-1 text-[14px] leading-6 text-white/90">&ldquo;Above $250&rdquo; means:</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[12.5px]">
            <span className={`rounded-full px-3 py-1.5 transition-colors duration-200 ${picked ? "bg-[rgb(var(--tone))] text-[#0a0a0a]" : "bg-[#262626] text-white/80"}`}>At the deadline</span>
            <span className="rounded-full bg-[#262626] px-3 py-1.5 text-white/80">Any time before the deadline</span>
          </div>
        </div>
        {picked && (
          <div className="pop-in overflow-hidden rounded-xl bg-[#101010] ring-1 ring-white/[0.07]">
            <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-2.5 text-[12px] text-white/65">
              <span>Draft rules</span>
              <span className={`ml-auto rounded px-1.5 py-0.5 text-[10.5px] ${ready ? "bg-[rgb(var(--tone)/0.18)] text-[rgb(var(--tone))]" : "bg-white/10 text-white/70"}`}>
                {ready ? "Ready to lock" : "1 question left"}
              </span>
            </div>
            <div className="space-y-1.5 px-4 py-3 font-mono text-[12.5px]">
              <p className="text-white/70">Claim&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;SOL above $250</p>
              <p className="text-white/70">Deadline&nbsp;&nbsp;&nbsp;&nbsp;Fri 18 Dec, 13:00 UTC</p>
              <p
                className="-mx-1 rounded px-1"
                style={{ backgroundImage: "linear-gradient(90deg, rgb(var(--tone) / 0.3), rgb(var(--tone) / 0.3))", backgroundRepeat: "no-repeat", backgroundSize: `${sweep * 100}% 100%` }}
              >
                Counts when&nbsp;At the deadline
              </p>
            </div>
          </div>
        )}
      </div>
    </Frame>
  );
}

/* ---------- Lock ---------- */

function LockDemo({ play }: { play: boolean }) {
  const t = useClock(play, DEMO_END.lock);
  const progress = clamp(t / 4300);
  const line = (at: number, node: ReactNode) => (t >= at ? <p className="pop-in">{node}</p> : <p className="invisible">.</p>);
  return (
    <Frame id="lock" title="Lock" badge="Example">
      <Window
        title="whistle/lock"
        className="min-h-[280px]"
        right={
          <span className="flex items-center gap-2 font-mono text-[11px] text-white/65">
            <span className="h-1.5 w-16 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full bg-[rgb(var(--tone))]" style={{ width: `${progress * 100}%` }} />
            </span>
            {Math.round(progress * 100)}%
          </span>
        }
      >
        <div className="space-y-1.5 px-4 pb-4 pt-1 font-mono text-[12.5px] leading-5">
          {line(300, <><span className="text-white/65">▸</span> @rina takes the other side {t >= 1200 && <span className="text-[#5ecb7f]">✓</span>}</>)}
          {line(1500, <><span className="text-white/65">▸</span> rules hash <span className="text-white/65">sha256 9f3c…a1e0</span></>)}
          {line(2400, <><span className="text-white/65">▸</span> lock_challenge <span className="text-white/65">(devnet)</span> {t >= 4200 && <span className="text-[#5ecb7f]">✓</span>}</>)}
          {line(4300, <><span className="text-[rgb(var(--tone))]">✦</span> Kick-off. Rules can&apos;t change now.</>)}
          {t >= 4900 && (
            <div className="pop-in mt-3 overflow-hidden rounded-md text-[12px]">
              <p className="bg-[#3b1e22] px-2 py-0.5 text-[#ff8a98]">- status: &quot;open&quot;</p>
              <p className="bg-[#1e3b26] px-2 py-0.5 text-[#7be39a]">+ status: &quot;locked&quot;</p>
            </div>
          )}
        </div>
      </Window>
    </Frame>
  );
}

/* ---------- Settle: the latest real verdict ---------- */

function SettleDemo({ play, real }: { play: boolean; real: RealVerdict }) {
  useClock(play, DEMO_END.settle);
  if (!real) {
    return (
      <Frame id="settle" title="Settle" badge="Live">
        <div className="grid min-h-[260px] place-items-center text-center text-[14px] text-white/65">No settled call yet. The first verdict will show here.</div>
      </Frame>
    );
  }
  const tone = real.tone === "red" ? "bg-[#ff6b5e]/15 text-[#ff8a7a]" : "bg-[rgb(var(--tone)/0.15)] text-[rgb(var(--tone))]";
  return (
    <Frame id="settle" title="Settle" badge="Live">
      <div className="flex flex-col gap-4 pb-2">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 truncate font-mono text-[13px] text-white/90">{real.claim}</p>
          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] ${tone}`}>{real.outcome}</span>
        </div>
        <dl className="divide-y divide-white/[0.06] rounded-xl bg-[#101010] px-4 ring-1 ring-white/[0.07]">
          {real.rows.map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-4 py-2.5 text-[13px]">
              <dt className="text-white/65">{k}</dt>
              <dd className="truncate font-mono text-[12.5px]">{v}</dd>
            </div>
          ))}
        </dl>
        <Link
          href={real.href}
          className="flex items-center justify-center gap-1.5 rounded-full bg-[rgb(var(--tone))] px-5 py-3 text-[14px] font-medium text-[#0a0a0a] no-underline transition-[filter] hover:text-[#0a0a0a] hover:brightness-110"
        >
          Open the proof page <Arrow />
        </Link>
      </div>
    </Frame>
  );
}

/* ---------- VAR ---------- */

function VarDemo({ play }: { play: boolean }) {
  const t = useClock(play, DEMO_END.var);
  const pressed = t >= 1200;
  const waiting = t >= 1800 && t < 3300;
  const done = t >= 3300;
  return (
    <Frame id="var" title="VAR review" badge="Example">
      <div className="flex flex-col gap-4 pb-2">
        <div className="rounded-2xl bg-[#101010] p-4 ring-1 ring-white/[0.07]">
          <p className="text-[13.5px] leading-6 text-white/85">
            Full time: SOL closed at <span className="font-mono text-[12.5px]">$251.84</span>, claim held
            <Cite n={1} />
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 transition-colors duration-200 ${pressed ? "bg-[rgb(var(--tone))] text-[#0a0a0a]" : "bg-[#262626] text-white/80"}`}>
              Dispute
            </span>
            <span className="rounded-full bg-[#262626] px-3 py-1.5 text-white/80">Proof page</span>
            <span className="rounded-full border border-white/15 px-3 py-1.5 text-white/70">60 min window</span>
          </div>
        </div>
        <div className="min-h-[44px] text-[13px]">
          {waiting && (
            <p className="pop-in flex items-center gap-2 text-white/65">
              <Spinner />
              Reading a second CoinGecko source at the deadline…
            </p>
          )}
          {done && (
            <p className="pop-in flex items-center gap-2 text-white/70">
              <Check className="text-white/50" /> Sources are 0.3% apart. The call stands.
            </p>
          )}
        </div>
      </div>
    </Frame>
  );
}

/* ---------- switch ---------- */

export function DemoPanel({ id, play, real }: { id: DemoId; play: boolean; real: RealVerdict }) {
  const caption: Record<DemoId, string> = {
    claim: "Example conversation, the bot's real reply format",
    clarify: "Example: the same question the bot asks",
    lock: "Example output, not a real transaction",
    settle: real ? "Live: the latest settled call in the database" : "Live data, none yet",
    var: "Example of the dispute flow",
  };
  return (
    <div>
      {id === "claim" && <ClaimDemo play={play} />}
      {id === "clarify" && <ClarifyDemo play={play} />}
      {id === "lock" && <LockDemo play={play} />}
      {id === "settle" && <SettleDemo play={play} real={real} />}
      {id === "var" && <VarDemo play={play} />}
      <Caption>{caption[id]}</Caption>
    </div>
  );
}
