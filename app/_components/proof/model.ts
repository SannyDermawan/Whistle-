/** View model for the proof page: broadcast phase, scorebug and timeline, all derived from stored data. */
import type { ProofModel } from "@/src/web/data";
import { getRules } from "@/src/core/rules";
import { explorerTx } from "@/src/solana/client";

export type Phase = "drafting" | "open" | "live" | "settling" | "var-window" | "var-review" | "full-time" | "no-contest" | "dead";
export type Tone = "live" | "wait" | "win" | "red" | "neutral";

export interface PhaseInfo {
  phase: Phase;
  tone: Tone;
  pill: string;
  /** what the clock in the scorebug counts towards, if anything */
  clock: { to: string; label: string } | null;
  clockText: string | null;
}

export function phaseOf(m: ProofModel, now = Date.now()): PhaseInfo {
  const { row, terms: t, final } = m;
  const S = row.status;
  const dl = t?.deadline_utc ?? null;
  if (S === "CANCELLED" || S === "EXPIRED" || S === "REJECTED")
    return { phase: "dead", tone: "red", pill: S === "REJECTED" ? "Not refereed" : S === "EXPIRED" ? "Expired" : "Cancelled", clock: null, clockText: null };
  if (S === "DRAFT" || S === "CLARIFY") return { phase: "drafting", tone: "neutral", pill: "Drafting", clock: null, clockText: "rules being drafted" };
  if (S === "OPEN") return { phase: "open", tone: "wait", pill: "Open", clock: dl ? { to: dl, label: "Deadline in" } : null, clockText: "waiting for the other side" };
  if (S === "LOCKED" || S === "RESOLVING") {
    if (dl && Date.parse(dl) > now) return { phase: "live", tone: "live", pill: "Live", clock: { to: dl, label: "Deadline in" }, clockText: null };
    return { phase: "settling", tone: "live", pill: "Settling", clock: null, clockText: "reading pools" };
  }
  if (S === "DECIDED") return { phase: "var-window", tone: "wait", pill: "VAR window", clock: m.disputeEndsAt ? { to: m.disputeEndsAt, label: "Dispute closes in" } : null, clockText: null };
  if (S === "DISPUTED") return { phase: "var-review", tone: "wait", pill: "VAR review", clock: null, clockText: "second data path running" };
  if (final?.outcome === "NO_CONTEST") return { phase: "no-contest", tone: "red", pill: "No contest", clock: null, clockText: row.final_at ? "final" : null };
  return { phase: "full-time", tone: "win", pill: "Full time", clock: null, clockText: "final" };
}

export type StepState = "done" | "now" | "todo" | "bad";
export interface TimelineItem {
  label: string;
  at: string | null;
  note?: string;
  tx?: { href: string; label: string };
  state: StepState;
  dispute?: { to: string; minutes: number };
  countdownTo?: string;
}

export function timeline(m: ProofModel, now = Date.now()): TimelineItem[] {
  const { row, terms: t } = m;
  const S = row.status;
  const order = ["DRAFT", "CLARIFY", "OPEN", "LOCKED", "RESOLVING", "DECIDED", "DISPUTED", "FINAL"];
  const i = order.indexOf(S);
  const dead = S === "CANCELLED" || S === "EXPIRED" || S === "REJECTED";
  const reached = (s: string) => i >= order.indexOf(s);
  const rules = getRules(t?.rule_version ?? "v1");
  const dl = t?.deadline_utc ?? null;
  const tx = (sig: string | null, label: string) => (sig ? { href: explorerTx(sig), label } : undefined);
  const items: TimelineItem[] = [
    { label: "Rules drafted", at: row.created_at, note: dead && !t ? (row.last_error ?? S.toLowerCase()) : undefined, state: dead && !t ? "bad" : "done" },
    {
      label: "Kick-off · rules locked",
      at: row.locked_at,
      note: S === "OPEN" ? "waiting for someone to take the other side" : dead && t ? S.toLowerCase() : undefined,
      tx: tx(row.lock_tx, "lock tx"),
      state: dead ? (t ? "bad" : "todo") : reached("LOCKED") ? "done" : S === "OPEN" ? "now" : "todo",
    },
    {
      label: "Deadline",
      at: dl,
      state: dead ? "todo" : reached("DECIDED") ? "done" : reached("LOCKED") ? "now" : "todo",
      countdownTo: dl && Date.parse(dl) > now && !dead ? dl : undefined,
      note: reached("LOCKED") && !reached("DECIDED") && dl && Date.parse(dl) <= now ? `settles ${rules.settle_delay_min} min after, once minute candles are final` : undefined,
    },
    { label: "Verdict", at: row.decided_at, tx: tx(row.decide_tx, "verdict tx"), state: reached("DECIDED") ? "done" : "todo" },
    {
      label: "VAR window",
      at: m.disputeEndsAt,
      note: S === "DISPUTED" ? "dispute raised: second data path running" : reached("FINAL") ? (m.final?.dispute ? "disputed" : "closed without a dispute") : `${rules.dispute_window_min} min for the losing side`,
      state: S === "DECIDED" || S === "DISPUTED" ? "now" : reached("FINAL") ? "done" : "todo",
      dispute: S === "DECIDED" && m.disputeEndsAt ? { to: m.disputeEndsAt, minutes: rules.dispute_window_min } : undefined,
    },
    {
      label: "Full time",
      at: row.final_at,
      tx: tx(row.final_tx, "final tx"),
      state: S === "FINAL" ? (m.final?.outcome === "NO_CONTEST" ? "bad" : "done") : "todo",
    },
  ];
  return items;
}

export function who(m: ProofModel, id: string | null, fallback: string): string {
  if (!id) return fallback;
  const u = m.usernames[id];
  return u ? "@" + u : fallback;
}

/** Evidence steps for the VAR player, with explorer links resolved on the server. */
export function varSteps(m: ProofModel) {
  return m.evidence
    .filter((s) => s.title !== "Chart data")
    .map((s) => {
      const txSig = s.kind === "chain" ? (s.numbers?.tx as string | undefined) : undefined;
      const link = txSig ? explorerTx(txSig) : s.detail?.startsWith("http") ? s.detail : s.url;
      return { ...s, link: link ?? null };
    });
}
export type VarStep = ReturnType<typeof varSteps>[number];
