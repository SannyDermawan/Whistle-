/**
 * Number guard for verdict explanations. Every number in a message must come from the evidence.
 * The LLM may write prose; this check decides whether that prose is allowed to be sent.
 */

export interface NumberToken {
  raw: string;
  value: number;
  decimals: number;
}

const NUM_RE = /(?<![\w.])[-−]?\$?\d[\d,]*(?:\.\d+)?(?:[eE][-+]?\d+)?%?/g;

export function extractNumbers(text: string): NumberToken[] {
  const out: NumberToken[] = [];
  for (const m of text.matchAll(NUM_RE)) {
    let raw = m[0];
    // Ignore digits that are part of identifiers (e.g. base58 addresses, hashes, "v1").
    const before = text[m.index! - 1];
    const after = text[m.index! + raw.length];
    if (before && /[A-Za-z]/.test(before)) continue;
    if (after && /[A-Za-z]/.test(after) && !/^[kKmMbBxX]\b/.test(text.slice(m.index! + raw.length))) continue;
    raw = raw.replace(/[−]/g, "-");
    const cleaned = raw.replace(/[$,%]/g, "");
    const value = Number(cleaned);
    if (!Number.isFinite(value)) continue;
    const dec = cleaned.includes(".") && !/e/i.test(cleaned) ? cleaned.split(".")[1]!.length : 0;
    out.push({ raw: m[0], value, decimals: dec });
  }
  return out;
}

/** Collect every finite number inside an evidence object, plus numbers written inside its strings. */
export function collectEvidenceNumbers(evidence: unknown, acc: number[] = []): number[] {
  if (typeof evidence === "number" && Number.isFinite(evidence)) acc.push(evidence);
  else if (typeof evidence === "string") {
    for (const t of extractNumbers(evidence)) acc.push(t.value);
  } else if (Array.isArray(evidence)) evidence.forEach((e) => collectEvidenceNumbers(e, acc));
  else if (evidence && typeof evidence === "object") {
    Object.values(evidence as Record<string, unknown>).forEach((e) => collectEvidenceNumbers(e, acc));
  }
  return acc;
}

/** A written number matches an evidence number if it is that number rounded to the written precision. */
export function numberMatches(token: NumberToken, v: number): boolean {
  const candidates = [v, Math.abs(v)];
  for (const c of candidates) {
    if (token.decimals === 0 && Math.abs(token.value) < 1 && c !== 0 && Math.abs(c) < 1) {
      // "0" only matches a true zero
      continue;
    }
    const tol = 0.5 * Math.pow(10, -token.decimals) + Math.abs(c) * 1e-12;
    if (Math.abs(Math.abs(token.value) - Math.abs(c)) <= tol) return true;
  }
  return false;
}

export interface GuardResult {
  ok: boolean;
  unknown: string[];
}

export function guardExplanation(text: string, evidence: unknown): GuardResult {
  const allowed = collectEvidenceNumbers(evidence);
  const unknown: string[] = [];
  for (const tok of extractNumbers(text)) {
    if (!allowed.some((v) => numberMatches(tok, v))) unknown.push(tok.raw);
  }
  return { ok: unknown.length === 0, unknown };
}

/** Format a USD price with enough significant digits for tiny memecoin prices. */
export function fmtUsd(x: number): string {
  if (x === 0) return "$0";
  const abs = Math.abs(x);
  if (abs >= 1000) return "$" + x.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (abs >= 1) return "$" + x.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  const digits = Math.min(12, Math.max(2, -Math.floor(Math.log10(abs)) + 4));
  return "$" + x.toFixed(digits).replace(/0+$/, "");
}

/** Display only: rounds raw decimals in a stored sentence ("56.42411589209005 USD" -> "$56.4241"). Stored text and hashes keep every digit. */
export function tidyNumbers(text: string): string {
  return text
    .replace(/(?<![\w.])(\d+\.\d{3,})\s?%/g, (_, n: string) => fmtPct(Number(n)))
    .replace(/(?<![\w.,$])(\d+(?:\.\d+)?)\sUSD\b/g, (_, n: string) => fmtUsd(Number(n)))
    .replace(/(?<![\w.,])(\$?)(\d+\.\d{5,})(?![\w%]|\.\d)/g, (_, d: string, n: string) => (d ? fmtUsd(Number(n)) : fmtUsd(Number(n)).slice(1)));
}

export function fmtPct(x: number): string {
  return x.toFixed(2) + "%";
}
