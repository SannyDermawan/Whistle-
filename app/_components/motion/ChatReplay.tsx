"use client";
import { useEffect, useRef, useState } from "react";

/**
 * The whole life of one challenge, replayed in a Telegram frame: loose sentence, one question,
 * rules card, someone takes the other side, lock on Solana, deadline, verdict.
 * Plays only while visible (godly / recent.design pattern) and restarts on its own.
 */
type Ev =
  | { at: number; kind: "msg"; id: string }
  | { at: number; kind: "typing"; on: boolean }
  | { at: number; kind: "tap"; id: string }
  | { at: number; kind: "clock" };

const SCRIPT: Ev[] = [
  { at: 300, kind: "msg", id: "andi" },
  { at: 900, kind: "typing", on: true },
  { at: 1900, kind: "msg", id: "ask" },
  { at: 3000, kind: "tap", id: "ask-at" },
  { at: 3500, kind: "typing", on: true },
  { at: 4400, kind: "msg", id: "rules" },
  { at: 5900, kind: "tap", id: "rules-other" },
  { at: 6400, kind: "msg", id: "lock" },
  { at: 7700, kind: "clock" },
  { at: 9800, kind: "typing", on: true },
  { at: 10700, kind: "msg", id: "verdict" },
];
const END = 15500;
const LABELS = ["Ask", "Clarify", "Rules", "Lock", "Settle"];

export function ChatReplay() {
  const [shown, setShown] = useState<string[]>([]);
  const [typing, setTyping] = useState(false);
  const [taps, setTaps] = useState<string[]>([]);
  const [clock, setClock] = useState(false);
  const [run, setRun] = useState(0);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(!!e?.isIntersecting), { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setShown(SCRIPT.filter((e) => e.kind === "msg").map((e) => (e as { id: string }).id));
      setTaps(["ask-at", "rules-other"]);
      setClock(true);
      return;
    }
    setShown([]); setTaps([]); setTyping(false); setClock(false);
    const timers = SCRIPT.map((e) =>
      setTimeout(() => {
        if (e.kind === "msg") { setTyping(false); setShown((s) => [...s, e.id]); }
        if (e.kind === "typing") setTyping(e.on);
        if (e.kind === "tap") setTaps((t) => [...t, e.id]);
        if (e.kind === "clock") setClock(true);
      }, e.at),
    );
    timers.push(setTimeout(() => setRun((r) => r + 1), END));
    return () => timers.forEach(clearTimeout);
  }, [visible, run]);

  useEffect(() => {
    const b = body.current;
    if (b) b.scrollTo({ top: b.scrollHeight, behavior: "smooth" });
  }, [shown, typing, clock]);

  const has = (id: string) => shown.includes(id);
  const tapped = (id: string) => (taps.includes(id) ? " tapped" : "");
  const stage = has("verdict") ? 4 : has("lock") ? 3 : has("rules") ? 2 : has("ask") ? 1 : 0;

  return (
    <div className="phone" ref={root} aria-label="Replay of a challenge in a Telegram group">
      <div className="phone-top">
        <div className="av">DJ</div>
        <div>
          <b>Degen Jaksel</b>
          <span>{typing ? "Whistle is typing…" : "4 members, Whistle"}</span>
        </div>
      </div>
      <div className="phone-body" ref={body}>
        {has("andi") && (
          <div className="msg me in">
            <div className="who">Andi</div>
            /whistle BONK tembus 0,00003 Jumat malam
          </div>
        )}
        {has("ask") && (
          <div className="msg bot in">
            <div className="who">Whistle</div>
            &ldquo;Tembus&rdquo; artinya:
            <div className="kb">
              <span className={"w" + tapped("ask-at")}>Tepat saat deadline</span>
              <span className="w">Kapan saja sebelum deadline</span>
            </div>
          </div>
        )}
        {has("rules") && (
          <div className="msg bot in">
            <div className="who">Whistle</div>
            <b>Rules card</b> <span className="card-b">#k3f9a2</span>
            <div className="rc">
              <span>Claim</span><span>BONK above $0.00003 at the deadline</span>
              <span>Deadline</span><span>Fri 12 Dec 20:00 WIB</span>
              <span>Settled by</span><span>median of 1-min closes, 3 pools</span>
            </div>
            <div className="kb">
              <span>10 pts</span><span>25 pts</span><span>50 pts</span>
              <span className={"w" + tapped("rules-other")}>Take the other side</span>
            </div>
          </div>
        )}
        {has("lock") && (
          <div className="sys in">
            <span className="lockic" aria-hidden>◆</span> Locked on Solana · rules hash <span className="mono">9f3a…c21e</span>
          </div>
        )}
        {clock && (
          <div className="sys in clock">
            <span className="pulse" /> Fri 20:00 WIB · deadline reached · reading 3 pools
          </div>
        )}
        {typing && (
          <div className="msg bot typing in" aria-hidden>
            <i /><i /><i />
          </div>
        )}
        {has("verdict") && (
          <div className="msg bot in verdict">
            <div className="who">Whistle</div>
            <span className="card-show" aria-hidden />
            <b>@budi wins.</b> BONK at the deadline: $0.00002871, median of 3 pools. Threshold $0.00003. Pools agreed within 0.42%.
            <div className="kb">
              <span>Dispute</span>
              <span className="w" style={{ gridColumn: "2 / -1" }}>Proof page ↗</span>
            </div>
          </div>
        )}
      </div>
      <div className="phone-steps" aria-hidden>
        {LABELS.map((l, i) => (
          <span key={l} className={i < stage ? "done" : i === stage ? "now" : ""}>{l}</span>
        ))}
      </div>
    </div>
  );
}
