/** Deterministic verdict text. Used as-is, or as the fallback when an LLM explanation fails the number guard. */
import type { Verdict } from "./engine";
import { fmtPct, fmtUsd } from "./explain";
import type { DisputeResult } from "./dispute";
import { claimText, type Terms } from "./terms";

export function outcomeLabel(v: Pick<Verdict, "outcome">, terms: Pick<Terms, "challenger_tg" | "opponent_tg">): string {
  const a = terms.challenger_tg.username ? "@" + terms.challenger_tg.username : "Side A";
  const b = terms.opponent_tg?.username ? "@" + terms.opponent_tg.username : "Side B";
  if (v.outcome === "WIN_A") return `${a} wins`;
  if (v.outcome === "WIN_B") return `${b} wins`;
  return "No contest";
}

export function narrateVerdict(terms: Terms, v: Verdict): string {
  const claim = claimText(terms);
  const lines: string[] = [];
  if (v.outcome === "NO_CONTEST") {
    lines.push(`No contest. ${v.no_contest?.detail ?? ""}`.trim());
    lines.push(`Claim was: ${claim}. Points go back to both sides.`);
    return lines.join("\n");
  }
  const verb = v.claim_true ? "held" : "did not hold";
  lines.push(`The claim "${claim}" ${verb}.`);
  if (v.end?.p !== undefined && (terms.kind === "above_at" || terms.kind === "below_at")) {
    lines.push(
      `Price at the deadline: ${fmtUsd(v.end.p)} (median of ${v.end.valid_pools} pools), threshold ${fmtUsd(Number(terms.threshold))}.`,
    );
    if (v.end.spread_pct !== undefined) lines.push(`Pools agreed within ${fmtPct(v.end.spread_pct)}.`);
  }
  if (terms.kind === "pct_change_by" && v.start?.p !== undefined && v.end?.p !== undefined) {
    lines.push(
      `Start ${fmtUsd(v.start.p)}, deadline ${fmtUsd(v.end.p)}: change ${fmtPct(Number(v.numbers.change_pct))} vs target ${terms.pct}%.`,
    );
  }
  if (terms.kind === "outperform") {
    lines.push(
      `${terms.token.symbol} ${fmtPct(Number(v.numbers.change_pct))} vs ${terms.other_token?.symbol} ${fmtPct(Number(v.numbers.other_change_pct))}.`,
    );
  }
  if ((terms.kind === "touch_above" || terms.kind === "touch_below") && v.touch) {
    if (v.touch.touched_price !== undefined) {
      lines.push(`First qualifying minute: ${new Date(v.touch.touched_at! * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC at ${fmtUsd(v.touch.touched_price)}.`);
    } else if (v.touch.extreme_price !== undefined) {
      lines.push(`Closest it got: ${fmtUsd(v.touch.extreme_price)} vs threshold ${fmtUsd(Number(terms.threshold))}.`);
    }
  }
  return lines.join("\n");
}

export function narrateDispute(d: DisputeResult): string {
  if (d.result === "UPHELD") return `Dispute checked: verdict upheld. ${d.detail}`;
  if (d.result === "NO_CONTEST") return `Dispute checked: changed to NO CONTEST. ${d.detail}`;
  return `Dispute checked: ${d.detail}`;
}

export const ATTRIBUTION = "Data by CoinGecko API (GeckoTerminal onchain pools).";
