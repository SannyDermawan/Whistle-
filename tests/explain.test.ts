import { describe, expect, it } from "vitest";
import { extractNumbers, guardExplanation, fmtUsd, tidyNumbers } from "../src/core/explain";
import { resolveTerms } from "../src/core/engine";
import { narrateVerdict } from "../src/core/narrate";
import { getRules } from "../src/core/rules";
import { canonicalJson, hashCanonical } from "../src/core/canonical";
import { termsHash } from "../src/core/terms";
import { D, flat, series, terms } from "./helpers";

const cfg = getRules("v1");

describe("number guard", () => {
  const evidence = { price: 0.0000311234, threshold: 0.00003, valid_pools: 3, spread_pct: 1.234567 };

  it("accepts numbers that are rounded evidence numbers", () => {
    const r = guardExplanation("BONK closed at $0.0000311 across 3 pools (spread 1.23%), above $0.00003.", evidence);
    expect(r).toEqual({ ok: true, unknown: [] });
  });

  it("rejects a number that is not in the evidence", () => {
    const r = guardExplanation("BONK closed at $0.0000412 across 3 pools.", evidence);
    expect(r.ok).toBe(false);
    expect(r.unknown).toContain("$0.0000412");
  });

  it("rejects a made-up percentage", () => {
    expect(guardExplanation("It rallied 18% today.", evidence).ok).toBe(false);
  });

  it("rejects a made-up count", () => {
    expect(guardExplanation("Checked 7 pools.", evidence).ok).toBe(false);
  });

  it("ignores digits inside addresses and identifiers", () => {
    expect(extractNumbers("pool 5zpyutJu9ee6 and rule v1").length).toBe(0);
  });

  it("does not let 0 stand for a small non-zero value", () => {
    expect(guardExplanation("Price was 0.", { p: 0.00002 }).ok).toBe(false);
  });

  it("deterministic narration always passes the guard", () => {
    const primary = ["a", "b", "c"].map((p, i) => series(p, flat(D - 3600, D, 0.0000310 + i * 1e-7)));
    const t = terms();
    const v = resolveTerms({ terms: t, primary }, cfg);
    const text = narrateVerdict(t, v);
    const ev = { numbers: v.numbers, end: v.end, terms: t };
    expect(guardExplanation(text, ev)).toEqual({ ok: true, unknown: [] });
  });

  it("formats tiny prices with significant digits", () => {
    expect(fmtUsd(0.0000018835)).toBe("$0.0000018835");
    expect(fmtUsd(60.8222)).toBe("$60.8222");
  });
});

describe("canonical hashing", () => {
  it("is independent of key order", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
    expect(hashCanonical({ b: 1, a: 2 })).toBe(hashCanonical({ a: 2, b: 1 }));
  });
  it("terms hash changes when any rule field changes", () => {
    expect(termsHash(terms())).not.toBe(termsHash(terms({ threshold: "0.000031" })));
    expect(termsHash(terms())).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("tidyNumbers (display only)", () => {
  it("rounds raw prices and leaves everything else alone", () => {
    expect(tidyNumbers("The price was 56.42411589209005 USD, below the 100 USD threshold.")).toBe("The price was $56.4241, below the $100 threshold.");
    expect(tidyNumbers("It closed at $0.0000178234567 in pool_5rCf1D, spread 0.10650647%.")).toBe("It closed at $0.000017823 in pool_5rCf1D, spread 0.11%.");
    expect(tidyNumbers("2026-12-15T18:13:00.000Z, SOL / USDC, 3 of 3 pools, $59.8597, 5%")).toBe("2026-12-15T18:13:00.000Z, SOL / USDC, 3 of 3 pools, $59.8597, 5%");
  });
});
