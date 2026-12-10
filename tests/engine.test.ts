import { describe, expect, it } from "vitest";
import { median, pricePoint, readPool, resolveTerms } from "../src/core/engine";
import { getRules } from "../src/core/rules";
import { checkDispute } from "../src/core/dispute";
import { D, flat, series, terms } from "./helpers";

const cfg = getRules("v1");
const H = 3600;

describe("median", () => {
  it("odd and even", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
});

describe("readPool", () => {
  it("uses the five one-minute closes before the deadline", () => {
    const c = flat(D - H, D, 1, 60, { [D - 300]: 1, [D - 240]: 2, [D - 180]: 3, [D - 120]: 4, [D - 60]: 5 });
    const r = readPool(series("p1", c), D, cfg);
    expect(r.valid).toBe(true);
    expect(r.p_pool).toBe(3);
    expect(r.candles_in_window).toBe(5);
  });

  it("carries the last close forward through minutes without trades", () => {
    const c = flat(D - 20 * 60, D - 10 * 60, 2); // last trade ends 10 min before deadline
    const r = readPool(series("p1", c), D, cfg);
    expect(r.valid).toBe(true);
    expect(r.p_pool).toBe(2);
    expect(r.slots.every((s) => s.carried)).toBe(true);
  });

  it("rejects a stale pool", () => {
    const c = flat(D - 3 * H, D - 2 * H, 2);
    const r = readPool(series("p1", c), D, cfg);
    expect(r.valid).toBe(false);
    expect(r.invalid_reason).toBe("stale");
  });

  it("rejects low liquidity at lock", () => {
    const r = readPool(series("p1", flat(D - H, D, 1), 10_000), D, cfg);
    expect(r.invalid_reason).toBe("low_liquidity");
  });

  it("rejects a pool with no data", () => {
    expect(readPool(series("p1", null), D, cfg).invalid_reason).toBe("no_data");
  });

  it("ignores candles after the deadline", () => {
    const c = flat(D - H, D + H, 1, 60, { [D]: 100, [D + 60]: 100 });
    expect(readPool(series("p1", c), D, cfg).p_pool).toBe(1);
  });
});

describe("resolveTerms above/below", () => {
  const three = (a: number, b: number, c: number) => [
    series("p1", flat(D - H, D, a)),
    series("p2", flat(D - H, D, b)),
    series("p3", flat(D - H, D, c)),
  ];

  it("WIN_A when the median is above the threshold", () => {
    const v = resolveTerms({ terms: terms(), primary: three(0.0000310, 0.0000311, 0.0000312) }, cfg);
    expect(v.outcome).toBe("WIN_A");
    expect(v.end?.p).toBeCloseTo(0.0000311, 12);
  });

  it("WIN_B when below", () => {
    const v = resolveTerms({ terms: terms(), primary: three(0.0000290, 0.0000291, 0.0000292) }, cfg);
    expect(v.outcome).toBe("WIN_B");
  });

  it("equal to the threshold is not above (WIN_B)", () => {
    const v = resolveTerms({ terms: terms(), primary: three(0.00003, 0.00003, 0.00003) }, cfg);
    expect(v.outcome).toBe("WIN_B");
  });

  it("below_at mirrors above_at", () => {
    const v = resolveTerms({ terms: terms({ kind: "below_at" }), primary: three(0.0000290, 0.0000291, 0.0000292) }, cfg);
    expect(v.outcome).toBe("WIN_A");
  });

  it("NO_CONTEST when fewer than 2 pools are valid", () => {
    const v = resolveTerms(
      { terms: terms(), primary: [series("p1", flat(D - H, D, 1)), series("p2", null), series("p3", flat(D - 5 * H, D - 4 * H, 1))] },
      cfg,
    );
    expect(v.outcome).toBe("NO_CONTEST");
    expect(v.no_contest?.code).toBe("insufficient_valid_pools");
  });

  it("NO_CONTEST when pools disagree by more than 5%", () => {
    const v = resolveTerms({ terms: terms(), primary: three(1.0, 1.0, 1.2) }, cfg);
    // median of [1,1,1.2] is 1 but spread is 20%
    expect(v.outcome).toBe("NO_CONTEST");
    expect(v.no_contest?.code).toBe("pool_spread");
  });

  it("NO_CONTEST on a spike in the window", () => {
    const spiky = flat(D - H, D, 1, 60, { [D - 120]: 4 });
    const v = resolveTerms(
      { terms: terms({ threshold: "0.5" }), primary: [series("p1", spiky), series("p2", flat(D - H, D, 1)), series("p3", flat(D - H, D, 1))] },
      cfg,
    );
    expect(v.outcome).toBe("NO_CONTEST");
    expect(v.no_contest?.code).toBe("spike");
  });

  it("NO_CONTEST when no data at all", () => {
    const v = resolveTerms({ terms: terms(), primary: [series("p1", null), series("p2", null)] }, cfg);
    expect(v.no_contest?.code).toBe("data_unavailable");
  });

  it("is deterministic", () => {
    const input = { terms: terms(), primary: three(0.0000310, 0.0000311, 0.0000312) };
    expect(JSON.stringify(resolveTerms(input, cfg))).toBe(JSON.stringify(resolveTerms(input, cfg)));
  });

  it("refuses a different rule version", () => {
    expect(() => resolveTerms({ terms: terms({ rule_version: "v0" }), primary: [] }, cfg)).toThrow();
  });
});

describe("pct_change_by", () => {
  const S = D - 24 * H;
  const t = terms({ kind: "pct_change_by", threshold: undefined, pct: "10", start_utc: new Date(S * 1000).toISOString() });
  const mk = (startPx: number, endPx: number) =>
    ["p1", "p2", "p3"].map((p) => series(p, [...flat(S - H, S + H, startPx), ...flat(D - H, D, endPx)]));

  it("WIN_A when up at least pct", () => {
    expect(resolveTerms({ terms: t, primary: mk(1, 1.11) }, cfg).outcome).toBe("WIN_A");
  });
  it("WIN_B when not", () => {
    expect(resolveTerms({ terms: t, primary: mk(1, 1.05) }, cfg).outcome).toBe("WIN_B");
  });
  it("negative pct means down at least", () => {
    const down = { ...t, pct: "-10" };
    expect(resolveTerms({ terms: down, primary: mk(1, 0.85) }, cfg).outcome).toBe("WIN_A");
    expect(resolveTerms({ terms: down, primary: mk(1, 0.95) }, cfg).outcome).toBe("WIN_B");
  });
});

describe("outperform", () => {
  const S = D - 24 * H;
  const t = terms({
    kind: "outperform",
    threshold: undefined,
    start_utc: new Date(S * 1000).toISOString(),
    other_token: { mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana" },
  });
  const mk = (a: number, b: number) => ["p1", "p2"].map((p) => series(p, [...flat(S - H, S + H, a), ...flat(D - H, D, b)]));
  it("compares percentage changes", () => {
    expect(resolveTerms({ terms: t, primary: mk(1, 1.2), other: mk(100, 110) }, cfg).outcome).toBe("WIN_A");
    expect(resolveTerms({ terms: t, primary: mk(1, 1.05), other: mk(100, 110) }, cfg).outcome).toBe("WIN_B");
  });
});

describe("touch kinds", () => {
  const S = D - 6 * H;
  const t = terms({ kind: "touch_above", threshold: "2", start_utc: new Date(S * 1000).toISOString() });

  it("WIN_A when two agreeing pools trade above the threshold", () => {
    const over = { [S + 2 * H]: 2.1 };
    const v = resolveTerms(
      { terms: t, primary: [series("p1", flat(S - H, D, 1.5, 60, over)), series("p2", flat(S - H, D, 1.5, 60, over))] },
      cfg,
    );
    expect(v.outcome).toBe("WIN_A");
    expect(v.touch?.touched_at).toBe(S + 2 * H);
  });

  it("a spike in one pool alone does not count as a touch", () => {
    const v = resolveTerms(
      {
        terms: t,
        primary: [series("p1", flat(S - H, D, 1.5, 60, { [S + 2 * H]: 5 })), series("p2", flat(S - H, D, 1.5)), series("p3", flat(S - H, D, 1.5))],
      },
      cfg,
    );
    expect(v.outcome).toBe("WIN_B");
  });

  it("NO_CONTEST when coverage is too low to prove it never touched", () => {
    const v = resolveTerms({ terms: t, primary: [series("p1", flat(S - H, D, 1.5)), series("p2", flat(S - H, S + H, 1.5))] }, cfg);
    expect(v.outcome).toBe("NO_CONTEST");
    expect(v.no_contest?.code).toBe("low_coverage");
  });
});

describe("pricePoint", () => {
  it("reports spread and valid count", () => {
    const pp = pricePoint([series("a", flat(D - H, D, 1)), series("b", flat(D - H, D, 1.02))], D, cfg);
    expect(pp.valid_pools).toBe(2);
    expect(pp.spread_pct).toBeCloseTo(2, 6);
  });
});

describe("dispute", () => {
  it("upholds within tolerance", () => {
    expect(checkDispute(1, D, [{ source: "coins_market_chart_range", t: D + 600, price: 1.03 }], cfg).result).toBe("UPHELD");
  });
  it("becomes NO_CONTEST beyond tolerance", () => {
    expect(checkDispute(1, D, [{ source: "coins_market_chart_range", t: D, price: 1.2 }], cfg).result).toBe("NO_CONTEST");
  });
  it("uses the point closest to the deadline", () => {
    const r = checkDispute(
      1,
      D,
      [
        { source: "coins_market_chart_range", t: D - 3000, price: 2 },
        { source: "coins_market_chart_range", t: D + 60, price: 1.01 },
      ],
      cfg,
    );
    expect(r.result).toBe("UPHELD");
    expect(r.second?.price).toBe(1.01);
  });
  it("is unavailable when no point is close enough", () => {
    expect(checkDispute(1, D, [{ source: "coins_market_chart_range", t: D + 7200, price: 1 }], cfg).result).toBe("UNAVAILABLE");
  });
});
