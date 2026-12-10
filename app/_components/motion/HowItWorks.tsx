"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Scrollytelling (bonkbot pattern): steps scroll past, the panel beside them stays put and shows the
 * active step. A rule fills as you go (UMA / GitHub timeline). On small screens each step carries
 * its own panel.
 */
const STEPS = [
  {
    k: "01",
    tag: "Clarify",
    h: "A loose sentence becomes exact rules.",
    p: "Whistle reads what people actually type, in English or Bahasa Indonesia, and asks only what is missing: which token (by mint, not ticker), which time zone, at the deadline or any time before. At most three questions, with buttons.",
  },
  {
    k: "02",
    tag: "Lock",
    h: "Rules are hashed onto Solana.",
    p: "When someone takes the other side, the pools are fixed and the SHA-256 of the rules goes into a program account. After that nobody, Whistle included, can change what was agreed.",
  },
  {
    k: "03",
    tag: "Settle",
    h: "Code computes the result from CoinGecko data.",
    p: "Three minutes after the deadline: each pool's one-minute closes in the last five minutes, the median per pool, then the median across pools. If the pools disagree or the data is thin, it is no contest.",
  },
  {
    k: "04",
    tag: "Prove",
    h: "Everyone gets a proof page.",
    p: "Every number links to the CoinGecko call it came from. The AI only writes the sentence, and a sentence with a number that is not in the evidence is thrown away. One dispute per verdict, within 60 minutes.",
  },
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const [fill, setFill] = useState(0);
  const sec = useRef<HTMLDivElement>(null);
  const refs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((r) => r && io.observe(r));
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = sec.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const f = (innerHeight * 0.5 - r.top) / r.height;
        setFill(Math.max(0, Math.min(1, f)));
      });
    };
    on();
    addEventListener("scroll", on, { passive: true });
    return () => { io.disconnect(); removeEventListener("scroll", on); };
  }, []);

  return (
    <div className="hiw" ref={sec}>
      <div className="hiw-steps">
        <div className="hiw-rail" aria-hidden><i style={{ transform: `scaleY(${fill})` }} /></div>
        {STEPS.map((s, i) => (
          <div key={s.k} ref={(el) => { refs.current[i] = el; }} data-i={i} className={`hiw-step${i === active ? " on" : i < active ? " past" : ""}`}>
            <div className="hiw-num"><span>{s.k}</span> {s.tag}</div>
            <h3>{s.h}</h3>
            <p>{s.p}</p>
            <div className="hiw-inline"><Panel i={i} on={i === active} /></div>
          </div>
        ))}
      </div>
      <div className="hiw-stage" aria-hidden>
        <div className="hiw-sticky">
          {STEPS.map((s, i) => (
            <div key={s.k} className={`hiw-panel${i === active ? " on" : ""}`}><Panel i={i} on={i === active} /></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Panel({ i, on }: { i: number; on: boolean }) {
  if (i === 0) return <Clarify on={on} />;
  if (i === 1) return <Lock on={on} />;
  if (i === 2) return <Settle on={on} />;
  return <Prove on={on} />;
}

function Clarify({ on }: { on: boolean }) {
  return (
    <div className={`pnl clarify${on ? " go" : ""}`}>
      <div className="pnl-h">What was typed</div>
      <p className="said">
        <mark style={{ ["--d" as string]: "100ms" }}>BONK</mark> <mark style={{ ["--d" as string]: "500ms" }}>tembus</mark> 0,00003{" "}
        <mark style={{ ["--d" as string]: "900ms" }}>Jumat malam</mark>
      </p>
      <div className="pnl-h" style={{ marginTop: 18 }}>What Whistle fixes</div>
      <dl className="fix">
        <div style={{ ["--d" as string]: "250ms" }}><dt>BONK</dt><dd>mint DezX…B263, not a look-alike</dd></div>
        <div style={{ ["--d" as string]: "650ms" }}><dt>tembus</dt><dd>asked: <b>at the deadline</b> or any time before</dd></div>
        <div style={{ ["--d" as string]: "1050ms" }}><dt>Jumat malam</dt><dd>asked for the hour: <b>Fri 20:00 WIB = 13:00 UTC</b></dd></div>
        <div style={{ ["--d" as string]: "1450ms" }}><dt>0,00003</dt><dd>$0.00003, Indonesian decimal comma read</dd></div>
      </dl>
    </div>
  );
}

const HEX = "0123456789abcdef";
const FINAL = "9f3a6b0e1c7d42a8e5f09b3c71d6a2e48c0f5b19d73e6a2f04b8c51d9e7ac21e";

function Lock({ on }: { on: boolean }) {
  const [h, setH] = useState(FINAL);
  const [done, setDone] = useState(true);
  useEffect(() => {
    if (!on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setDone(false);
    let n = 0;
    const t = setInterval(() => {
      n++;
      const fixed = Math.floor((n / 22) * FINAL.length);
      setH(FINAL.slice(0, fixed) + Array.from({ length: FINAL.length - fixed }, () => HEX[Math.floor(Math.random() * 16)]).join(""));
      if (fixed >= FINAL.length) { clearInterval(t); setDone(true); }
    }, 45);
    return () => clearInterval(t);
  }, [on]);
  return (
    <div className={`pnl lock${on ? " go" : ""}`}>
      <div className="pnl-h">Canonical rules</div>
      <pre className="json">{`{
  "token": { "symbol": "BONK", "mint": "DezX…B263" },
  "kind": "above_at",
  "threshold": "0.00003",
  "deadline_utc": "2026-12-12T13:00:00Z",
  "pools": ["Bonk/SOL", "Bonk/USDC", "Bonk/SOL (2)"],
  "rule_version": "v1"
}`}</pre>
      <div className="arrow-down" aria-hidden>↓ SHA-256</div>
      <div className="hashline mono">{h}</div>
      <div className={`onchain${done ? " ok" : ""}`}>
        <span className="lockic">◆</span> Solana program account
        <span className="st">{done ? "locked ✓" : "writing…"}</span>
      </div>
    </div>
  );
}

function Settle({ on }: { on: boolean }) {
  // Illustrative minute closes for three pools around a deadline at x = 300.
  const pools = [
    { c: "#16150f", ys: [92, 88, 95, 90, 86, 84, 88, 85, 83, 86, 84] },
    { c: "#2856c7", ys: [100, 96, 98, 94, 92, 90, 93, 89, 88, 87, 89] },
    { c: "#b2721b", ys: [84, 90, 86, 88, 83, 85, 82, 86, 84, 82, 85] },
  ];
  const x = (k: number) => 20 + k * 28;
  const Y = (v: number) => 46 + (v - 82) * 5; // stretch the band so the pools read as separate lines
  return (
    <div className={`pnl settle${on ? " go" : ""}`}>
      <div className="pnl-h">Last minutes before the deadline, three pools</div>
      <svg viewBox="0 0 340 170" className="mini-chart">
        <rect x={x(5)} y="16" width={x(10) - x(5)} height="132" className="win" />
        <line x1="20" x2="320" y1="32" y2="32" className="thr" />
        <text x="22" y="26" className="lbl red">threshold $0.00003</text>
        {pools.map((p, i) => {
          let d = `M${x(0)},${Y(p.ys[0]!)}`;
          p.ys.forEach((v, k) => { if (k) d += `H${x(k)}V${Y(v)}`; });
          return <path key={i} d={d} stroke={p.c} className="ln" style={{ ["--d" as string]: `${i * 180}ms` }} />;
        })}
        <line x1={x(10)} x2={x(10)} y1="16" y2="148" className="dl" />
        <circle cx={x(10)} cy={Y(86)} r="5" className="med" />
        <text x={x(5) + 4} y="160" className="lbl">5-min window</text>
        <text x={x(10) - 4} y="160" className="lbl" textAnchor="end">deadline</text>
      </svg>
      <div className="calc">
        <div style={{ ["--d" as string]: "900ms" }}><span>pool medians</span><span className="mono">0.00002865 · 0.00002871 · 0.00002877</span></div>
        <div style={{ ["--d" as string]: "1150ms" }}><span>median of pools</span><span className="mono"><b>$0.00002871</b></span></div>
        <div style={{ ["--d" as string]: "1400ms" }}><span>pools agree within</span><span className="mono">0.42% (limit 5%)</span></div>
      </div>
    </div>
  );
}

function Prove({ on }: { on: boolean }) {
  return (
    <div className={`pnl prove${on ? " go" : ""}`}>
      <div className="mini-receipt">
        <div className="pnl-h">Verdict · BONK above $0.00003</div>
        <div className="big">@budi wins</div>
        <div className="rows">
          <div><span>Price at deadline</span><span className="mono">$0.00002871</span></div>
          <div><span>Evidence</span><span className="mono">7 CoinGecko calls</span></div>
          <div><span>Explanation</span><span className="mono">numbers checked ✓</span></div>
          <div><span>Verdict hash</span><span className="mono">on Solana ✓</span></div>
        </div>
        <div className="ref-card" aria-hidden><span>FINAL</span></div>
      </div>
      <div className="dispute-row">
        <svg viewBox="0 0 36 36" className="ring"><circle cx="18" cy="18" r="15" /><circle cx="18" cy="18" r="15" className="fg" /></svg>
        <div><b>Dispute window</b><span>60 min · second CoinGecko path · never flips the result</span></div>
      </div>
    </div>
  );
}
