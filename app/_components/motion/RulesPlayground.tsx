"use client";
import { useMemo, useState } from "react";
import { pricePoint, type PoolSeries, type Candle } from "@/src/core/engine";
import { getRules, CURRENT_RULE_VERSION } from "@/src/core/rules";

/**
 * Try the rulebook. The verdict below is computed by the production engine (`pricePoint`, rule v1)
 * on candles built from the sliders. The prices are made up; the rules are not.
 */
const cfg = getRules(CURRENT_RULE_VERSION);
const D = 1_765_544_400; // a minute boundary; only relative times matter
const THR = 60;
const NAMES = ["SOL / USDC · Orca", "SOL / USDT · Raydium", "SOL / USDC · Meteora"];

function series(prices: number[], quiet: boolean, spike: boolean): PoolSeries[] {
  return prices.map((p, i) => {
    const candles: Candle[] = [];
    const end = quiet && i === 2 ? D - 40 * 60 : D;
    for (let t = D - 60 * 60; t < end; t += 60) {
      const wobble = Math.sin((t / 60 + i * 7) * 1.3) * 0.0015 * p;
      let c = p + wobble;
      if (spike && i === 1 && t === D - 2 * 60) c = p * 4;
      candles.push([t, c, c, c, c, 1000]);
    }
    return {
      pool: { address: `pool${i}`, dex: NAMES[i]!.split(" · ")[1]!, name: NAMES[i]!.split(" · ")[0]!, token_side: "base", quote_mint: "x", liquidity_usd_at_lock: 900_000 },
      candles,
    };
  });
}

const fmt = (v: number) => "$" + v.toFixed(3);
const REASON: Record<string, string> = { stale: "no trade in the last 30 min", no_data: "no data", low_liquidity: "too little liquidity", no_trade_before_window: "no trade before the window" };

export function RulesPlayground() {
  const [off, setOff] = useState([0.8, 1.1, 0.6]);
  const [quiet, setQuiet] = useState(false);
  const [spike, setSpike] = useState(false);
  const prices = off.map((o) => THR * (1 + o / 100));
  const pp = useMemo(() => pricePoint(series(prices, quiet, spike), D, cfg), [off, quiet, spike]); // eslint-disable-line react-hooks/exhaustive-deps

  const verdict = pp.no_contest || pp.p === undefined ? "nc" : pp.p > THR ? "held" : "failed";
  const title = verdict === "nc" ? "No contest" : verdict === "held" ? "Claim held" : "Claim failed";
  const why =
    verdict === "nc"
      ? pp.no_contest!.detail
      : `Median of ${pp.valid_pools} pools is ${fmt(pp.p!)}, ${pp.p! > THR ? "above" : pp.p! === THR ? "exactly on (equal is not above)" : "below"} ${fmt(THR)}. Pools agree within ${pp.spread_pct!.toFixed(2)}%.`;

  return (
    <div className="play">
      <div className="play-in">
        <div className="play-claim">
          <span className="eyebrow">Claim</span>
          <b>SOL is above {fmt(THR)} at the deadline</b>
        </div>
        {NAMES.map((n, i) => {
          const r = pp.pools[i]!;
          return (
            <label key={n} className={`pool-row${r.valid ? "" : " off"}`}>
              <span className="pool-name">
                <i style={{ background: ["#16150f", "#2856c7", "#b2721b"][i] }} />
                {n}
              </span>
              <input
                type="range" min={-8} max={8} step={0.1} value={off[i]}
                aria-label={`${n} price`}
                onChange={(e) => setOff((o) => o.map((v, k) => (k === i ? Number(e.target.value) : v)))}
              />
              <span className="mono pool-v">{r.valid ? fmt(r.p_pool!) : REASON[r.invalid_reason ?? ""] ?? "invalid"}</span>
            </label>
          );
        })}
        <div className="toggles">
          <button type="button" className={`tog${quiet ? " on" : ""}`} aria-pressed={quiet} onClick={() => setQuiet((q) => !q)}>
            Meteora pool goes quiet 40 min before
          </button>
          <button type="button" className={`tog${spike ? " on" : ""}`} aria-pressed={spike} onClick={() => setSpike((s) => !s)}>
            Raydium prints one wild trade
          </button>
          <button type="button" className="tog ghost" onClick={() => { setOff([0.8, 1.1, 0.6]); setQuiet(false); setSpike(false); }}>
            Reset
          </button>
        </div>
      </div>
      <div className={`play-out ${verdict}`} aria-live="polite">
        <div key={title} className="card-flip">
          <span className="ref-chip" aria-hidden />
          <div>
            <div className="eyebrow">Verdict, computed by rule {CURRENT_RULE_VERSION}</div>
            <div className="play-title">{title}</div>
          </div>
        </div>
        <p className="play-why">{why}</p>
        <div className="play-meter" aria-hidden>
          <span>pool spread</span>
          <div className="bar"><i style={{ width: `${Math.min(100, ((pp.spread_pct ?? 0) / (cfg.max_pool_spread_pct * 2)) * 100)}%` }} /><b style={{ left: "50%" }} /></div>
          <span className="mono">{pp.spread_pct !== undefined ? pp.spread_pct.toFixed(2) + "%" : "—"} / {cfg.max_pool_spread_pct}% limit</span>
        </div>
        <p className="small muted" style={{ marginTop: 12 }}>Same engine as production, fed with made-up candles. Drag a pool far from the others, or make one go quiet.</p>
      </div>
    </div>
  );
}
