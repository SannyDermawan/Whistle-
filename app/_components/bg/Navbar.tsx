"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Arrow, Chevron, External, Logo, Pill } from "./ui";

type PreviewId = "claim" | "clarify" | "lock" | "settle" | "var" | "docs" | "snippets" | "x402" | "status" | "proof" | "program";
type Item = { t: string; d?: string; href: string; ext?: boolean; pv: PreviewId };
type Menu = { id: string; label: string; items: Item[] };

const REPO = "https://github.com/SannyDermawan/Whistle-";

function menus(explorer: string): Menu[] {
  return [
    {
      id: "product",
      label: "Product",
      items: [
        { t: "Claim", d: "Type a price call the way you would in the group.", href: "/#claim", pv: "claim" },
        { t: "Clarify", d: "Whistle asks until the rules are exact.", href: "/#clarify", pv: "clarify" },
        { t: "Lock", d: "The rules hash goes on Solana at kick-off.", href: "/#lock", pv: "lock" },
        { t: "Settle", d: "Verdict from CoinGecko onchain pool data.", href: "/#settle", pv: "settle" },
        { t: "VAR review", d: "Dispute a call. It can be voided, never flipped.", href: "/#var", pv: "var" },
      ],
    },
    {
      id: "developers",
      label: "Developers",
      items: [
        { t: "API docs", d: "The Resolution API, MCP tools and x402.", href: "/docs", pv: "docs" },
        { t: "Snippets", d: "Copy-ready REST, MCP and x402 calls.", href: "/#developers", pv: "snippets" },
        { t: "Pay per verdict", d: "x402 in USDC on Solana devnet.", href: "/pricing", pv: "x402" },
      ],
    },
    {
      id: "trust",
      label: "Trust",
      items: [
        { t: "Live status", d: "Agent heartbeat, data calls and LLM spend.", href: "/status", pv: "status" },
        { t: "Proof pages", d: "Every call, with every number behind it.", href: "/#recent", pv: "proof" },
        { t: "Program on explorer", d: "The devnet program that holds the hashes.", href: explorer, ext: true, pv: "program" },
      ],
    },
  ];
}

const TONE: Record<PreviewId, string> = {
  claim: "110 168 255",
  clarify: "240 205 120",
  lock: "167 139 250",
  settle: "47 219 166",
  var: "240 140 170",
  docs: "47 219 166",
  snippets: "110 168 255",
  x402: "240 205 120",
  status: "110 231 183",
  proof: "94 200 220",
  program: "167 139 250",
};

const row = "rounded-xl bg-white/[0.045] ring-1 ring-white/[0.06]";

/** The small picture on the right of the menu. It follows the item under the pointer. All of it is example content. */
function Preview({ id }: { id: PreviewId }) {
  const wrap = "flex h-full flex-col justify-center gap-2 p-4 text-[12px]";
  const dot = <span className="size-1.5 shrink-0 rounded-full bg-[rgb(var(--tone))]" />;
  switch (id) {
    case "claim":
      return (
        <div className={wrap}>
          <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-[#2a2a2a] px-3 py-2 font-mono text-[11.5px]">/whistle SOL above 250 Fri 20:00 WIB</div>
          <div className="max-w-[92%] rounded-2xl rounded-bl-md bg-[#1c1c1c] px-3 py-2 leading-5 text-white/80">
            SOL above <span className="rounded bg-[rgb(var(--tone)/0.18)] px-1 font-mono text-[10.5px] text-[rgb(var(--tone))]">$250</span> at Fri 18 Dec, 13:00 UTC. Who takes the other side?
          </div>
        </div>
      );
    case "clarify":
      return (
        <div className={wrap}>
          <div className={`${row} p-3`}>
            <p className="leading-5 text-white/80">&ldquo;Above $250&rdquo; means:</p>
            <div className="mt-2.5 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full bg-[rgb(var(--tone))] px-2.5 py-1 text-[#0a0a0a]">At the deadline</span>
              <span className="rounded-full bg-[#262626] px-2.5 py-1">Any time before</span>
            </div>
          </div>
        </div>
      );
    case "lock":
      return (
        <div className={wrap}>
          <div className={`${row} space-y-1 px-3 py-3 font-mono text-[11px] leading-5`}>
            <p>
              <span className="text-muted">▸</span> rules hash <span className="text-white/60">9f3c…a1</span>
            </p>
            <p>
              <span className="text-muted">▸</span> lock_challenge <span className="text-[#5ecb7f]">✓</span>
            </p>
            <p className="text-[rgb(var(--tone))]">✦ Locked on Solana devnet</p>
          </div>
        </div>
      );
    case "settle":
      return (
        <div className={wrap}>
          <div className={`${row} divide-y divide-white/[0.06] px-3`}>
            {[
              ["Pools", "3 of 3 valid"],
              ["Spread", "0.4%"],
              ["At deadline", "$251.84"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2 text-[11px]">
                <span className="text-muted">{k}</span>
                <span className="font-mono">{v}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case "var":
      return (
        <div className={wrap}>
          <div className={`${row} p-3`}>
            <p className="leading-5 text-white/80">Second CoinGecko source is 0.3% away.</p>
            <div className="mt-2.5 flex gap-2 text-[11px]">
              <span className="rounded-full bg-[rgb(var(--tone))] px-2.5 py-1 text-[#0a0a0a]">The call stands</span>
              <span className="rounded-full bg-[#262626] px-2.5 py-1">Proof page</span>
            </div>
          </div>
        </div>
      );
    case "docs":
      return (
        <div className={wrap}>
          <div className={`${row} p-3`}>
            <p className="font-mono text-[10.5px] text-muted">/docs</p>
            <ul className="mt-2 space-y-1.5 text-[11.5px] text-white/85">
              {["POST /api/resolve", "MCP: resolve, get_verdict", "x402 payment flow"].map((x) => (
                <li key={x} className="flex items-center gap-2">
                  {dot}
                  {x}
                </li>
              ))}
            </ul>
          </div>
        </div>
      );
    case "snippets":
      return (
        <pre className="flex h-full flex-col justify-center overflow-hidden p-4 font-mono text-[11px] leading-5 text-white/80">
          <span className="tok-c"># settle a claim</span>
          {"\n"}
          <span className="tok-k">curl</span> -X POST /api/resolve
          {"\n  "}-d <span className="tok-s">{`'{ "token": "BONK",`}</span>
          {"\n       "}
          <span className="tok-s">{`"kind": "above_at" }'`}</span>
        </pre>
      );
    case "x402":
      return (
        <div className={`${wrap} items-center text-center`}>
          <p className="font-mono text-[34px] font-light leading-none tracking-[-0.04em] text-[rgb(var(--tone))]">$0.02</p>
          <p className="text-white/80">per verdict</p>
          <p className="text-[10.5px] text-muted">planned price, USDC on devnet for now</p>
        </div>
      );
    case "status":
      return (
        <div className={wrap}>
          <div className={`${row} divide-y divide-white/[0.06] px-3`}>
            {[
              ["Agent", "heartbeat"],
              ["CoinGecko", "calls, 24 h"],
              ["LLM spend", "vs budget"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-2 text-[11px]">
                <span className="text-muted">{k}</span>
                <span className="font-mono">{v}</span>
              </div>
            ))}
          </div>
        </div>
      );
    case "proof":
      return (
        <div className={wrap}>
          <p className="px-1 font-mono text-[10px] tracking-wide text-muted">RECENT CALLS</p>
          {[
            ["SOL", "Claim held"],
            ["BONK", "No contest"],
            ["JUP", "In play"],
          ].map(([s, o], i) => (
            <div key={s} className={`${row} flex items-center justify-between px-3 py-2`} style={{ opacity: 1 - i * 0.22 }}>
              <span className="flex items-center gap-2">
                <span className="grid h-5 min-w-8 place-items-center rounded bg-[rgb(var(--tone)/0.15)] px-1 font-mono text-[9px] text-[rgb(var(--tone))]">{s}</span>
                <span className="h-1.5 w-14 rounded-full bg-white/20" />
              </span>
              <span className="font-mono text-[10px] text-white/45">{o}</span>
            </div>
          ))}
        </div>
      );
    default:
      return (
        <div className={wrap}>
          <div className={`${row} p-3 font-mono text-[11px] leading-5`}>
            <p className="text-muted">program · devnet</p>
            <p className="text-white/85">lock_challenge</p>
            <p className="text-white/85">decide</p>
            <p className="text-white/85">finalize</p>
          </div>
        </div>
      );
  }
}

export default function Navbar({ bot, explorer }: { bot: string; explorer: string }) {
  const MENUS = menus(explorer);
  const [open, setOpen] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [past, setPast] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggers = useRef<Record<string, HTMLButtonElement | null>>({});
  const [left, setLeft] = useState(150);
  const [hot, setHot] = useState(0);
  // One highlight slides between the items instead of each item lighting up on its own.
  const [hl, setHl] = useState({ top: 0, left: 0, width: 0, height: 0, on: false, glide: false });
  const hlSeen = useRef(false);
  const moveHl = (el: HTMLElement) => {
    const glide = hlSeen.current;
    hlSeen.current = true;
    setHl({ top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight, on: true, glide });
  };
  const hideHl = () => {
    hlSeen.current = false;
    setHl((h) => ({ ...h, on: false, glide: false }));
  };

  useEffect(() => {
    const on = () => {
      setScrolled(window.scrollY > 8);
      setPast(window.scrollY > 520);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  useEffect(() => {
    if (!drawer) return;
    const menuBtn = menuBtnRef.current;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
      menuBtn?.focus();
    };
  }, [drawer]);

  const hold = (id: string) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    // the panel sits under the button that opened it
    const b = triggers.current[id];
    const w = wrapRef.current;
    if (b && w) {
      const x = b.getBoundingClientRect().left - w.getBoundingClientRect().left - 12;
      setLeft(Math.max(0, Math.min(x, w.clientWidth - 640)));
    }
    setHot(0);
    if (open !== id) hideHl();
    setOpen(id);
  };
  const release = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(null), 140);
  };

  const current = MENUS.find((m) => m.id === open);
  const hotItem = current ? (current.items[hot] ?? current.items[0]!) : null;
  const plain: [string, string][] = [
    ["Pricing", "/#pricing"],
    ["FAQ", "/#faq"],
  ];

  return (
    <header className="fixed inset-x-0 top-0 z-50" onMouseLeave={release} onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
      <div
        className={`pointer-events-none absolute inset-0 -z-10 bg-bg/85 backdrop-blur-[12px] transition-opacity duration-200 ${scrolled || open ? "opacity-100" : "opacity-0"}`}
      />
      <div ref={wrapRef} className="relative mx-auto max-w-[1280px] px-4 lg:px-6">
        <nav
          aria-label="Main"
          className={`flex h-16 items-center justify-between gap-4 border-b transition-colors duration-200 ${scrolled || open ? "border-line" : "border-transparent"}`}
        >
          <div className="flex items-center gap-9">
            <Link href="/" aria-label="Whistle home" className="text-white no-underline hover:text-white">
              <Logo />
            </Link>
            <ul className="hidden items-center gap-1 lg:flex">
              {MENUS.map((m) => (
                <li key={m.id}>
                  <button
                    ref={(el) => {
                      triggers.current[m.id] = el;
                    }}
                    type="button"
                    aria-expanded={open === m.id}
                    aria-haspopup="true"
                    onMouseEnter={() => hold(m.id)}
                    onFocus={() => hold(m.id)}
                    onClick={() => setOpen(open === m.id ? null : m.id)}
                    className="flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[14px] text-white/90 transition-colors duration-150 hover:text-white"
                  >
                    {m.label}
                    <Chevron className={`transition-transform duration-200 ${open === m.id ? "rotate-180" : ""}`} />
                  </button>
                </li>
              ))}
              {plain.map(([t, h]) => (
                <li key={t}>
                  <a href={h} onMouseEnter={() => setOpen(null)} className="rounded-full px-3.5 py-2 text-[14px] text-white/90 no-underline transition-colors hover:text-white">
                    {t}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <Pill tone="dark" size="sm" href="/status">
                <span aria-hidden className="size-1.5 rounded-full bg-[#6ee7b7]" style={{ animation: "live-dot 1.6s ease-in-out infinite" }} />
                Live status
              </Pill>
            </div>
            <div className={`${past ? "block" : "hidden"} sm:block`}>
              <Pill href={bot} size="sm" external>
                Add to Telegram <Arrow />
              </Pill>
            </div>
            <button
              ref={menuBtnRef}
              type="button"
              aria-label="Open menu"
              aria-expanded={drawer}
              onClick={() => setDrawer(true)}
              className="grid size-10 place-items-center rounded-full bg-pill lg:hidden"
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path d="M2 4.5h12M2 8h12M2 11.5h12" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </nav>

        {current && (
          <div
            key="panel"
            onMouseEnter={() => hold(current.id)}
            className="absolute top-[calc(100%-4px)] hidden w-[640px] overflow-hidden rounded-2xl bg-[#101010] ring-1 ring-white/[0.07] transition-[left] duration-300 ease-[var(--ease-panel)] lg:block"
            style={{ left, animation: "menu-in 300ms var(--ease-panel) both" }}
          >
            <div className="grid grid-cols-[1fr_0.95fr]">
              <ul key={current.id} className="relative p-3" onMouseLeave={hideHl}>
                <li
                  aria-hidden
                  className="pointer-events-none absolute rounded-xl bg-white/[0.055]"
                  style={{
                    top: hl.top,
                    left: hl.left,
                    width: hl.width,
                    height: hl.height,
                    opacity: hl.on ? 1 : 0,
                    transition: hl.glide
                      ? "top 150ms cubic-bezier(0.16,1,0.3,1), left 150ms cubic-bezier(0.16,1,0.3,1), width 150ms cubic-bezier(0.16,1,0.3,1), height 150ms cubic-bezier(0.16,1,0.3,1), opacity 100ms ease"
                      : "opacity 100ms ease",
                  }}
                />
                {current.items.map((it, i) => {
                  const inner = (
                    <>
                      <span className="flex items-center gap-1.5 text-[14px] font-medium">
                        {it.t}
                        {it.ext && <External className="text-muted" />}
                      </span>
                      {it.d && <span className="mt-0.5 block text-[12.5px] leading-5 text-muted">{it.d}</span>}
                    </>
                  );
                  const cls = "relative block rounded-xl px-3 py-2.5 no-underline hover:text-white";
                  return (
                    <li
                      key={it.t}
                      style={{ animation: `pop 250ms var(--ease-expo) both`, animationDelay: `${i * 25}ms` }}
                      onMouseEnter={(e) => {
                        setHot(i);
                        moveHl(e.currentTarget);
                      }}
                      onFocus={(e) => {
                        setHot(i);
                        moveHl(e.currentTarget);
                      }}
                    >
                      {it.ext ? (
                        <a href={it.href} target="_blank" rel="noopener noreferrer" className={cls}>
                          {inner}
                        </a>
                      ) : it.href.includes("#") ? (
                        <a href={it.href} className={cls} onClick={() => setOpen(null)}>
                          {inner}
                        </a>
                      ) : (
                        <Link href={it.href} className={cls} onClick={() => setOpen(null)}>
                          {inner}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="relative m-3 ml-0 min-h-[210px] overflow-hidden rounded-xl bg-card">
                <span className="absolute right-2.5 top-2.5 z-10 font-mono text-[10px] text-white/35">Example</span>
                <div key={current.id} className="h-full">
                  <div
                    key={hot}
                    className="h-full"
                    style={{ ["--tone" as string]: TONE[hotItem!.pv], animation: "fade 160ms ease-out both" }}
                  >
                    <Preview id={hotItem!.pv} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {drawer && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-bg px-4 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="flex h-16 items-center justify-between">
            <Logo />
            <button ref={closeRef} type="button" aria-label="Close menu" onClick={() => setDrawer(false)} className="grid size-10 place-items-center rounded-full bg-pill">
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
                <path d="m2 2 10 10M12 2 2 12" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </button>
          </div>
          <div className="mt-4 space-y-6">
            {MENUS.map((m) => (
              <div key={m.id}>
                <p className="mb-2 text-[12px] uppercase tracking-wider text-muted">{m.label}</p>
                <ul>
                  {m.items.map((it) => (
                    <li key={it.t} className="hairline-b">
                      <a
                        href={it.href}
                        target={it.ext ? "_blank" : undefined}
                        rel={it.ext ? "noopener noreferrer" : undefined}
                        onClick={() => setDrawer(false)}
                        className="flex items-center justify-between py-3.5 text-[18px] no-underline"
                      >
                        {it.t}
                        {it.ext && <External className="text-muted" />}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <ul>
              {plain.map(([t, h]) => (
                <li key={t} className="hairline-b">
                  <a href={h} onClick={() => setDrawer(false)} className="block py-3.5 text-[18px] no-underline">
                    {t}
                  </a>
                </li>
              ))}
              <li className="hairline-b">
                <a href={REPO} target="_blank" rel="noopener noreferrer" className="flex items-center justify-between py-3.5 text-[18px] no-underline">
                  GitHub <External className="text-muted" />
                </a>
              </li>
            </ul>
            <div className="sticky bottom-0 -mx-4 flex flex-col gap-3 border-t border-line bg-bg px-4 pb-6 pt-4">
              <Pill href={bot} full external>
                Add to Telegram <Arrow />
              </Pill>
              <Pill href="/status" tone="dark" full>
                Live status
              </Pill>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
