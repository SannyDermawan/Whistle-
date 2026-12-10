# Whistle resolution rules, v1

These rules are code (`src/core/engine.ts`, thresholds in `src/core/rules.ts`). Every challenge stores
the `rule_version` it was locked under, so changing a threshold later never changes an old verdict.
No language model is involved in any step below.

## 1. What gets locked

When the second side accepts, Whistle writes the **terms**: token mint, claim kind, threshold or
percentage, deadline in UTC, the display time zone, `rule_version`, and the pools the challenge will
be settled on. The SHA-256 of the canonical JSON of the terms (sorted keys, no whitespace) is committed
to the Solana program in a `Challenge` account. Nobody can change the terms after that.

## 2. Which pools

Pools are chosen once, at lock time, from CoinGecko's onchain pool list for the token:

| Filter | v1 value |
|---|---|
| The other side of the pool is a trusted quote asset | SOL, USDC, USDT |
| Liquidity at lock | at least $50,000 |
| Pool's price for the token vs CoinGecko's aggregated onchain price | within 5% |
| Order | highest 24h volume first |
| Pools kept | up to 3 |

At least 2 pools must pass, or the challenge cannot be opened. The filters exist because the pool list
can be gamed: while building Whistle we saw fake `MONERO / SOL` pools reporting $1-1.9 billion of
"liquidity" at the top of wrapped SOL's pool list (see `docs/RESEARCH.md`).

## 3. Price at a moment T

1. For each pool, take the one-minute closes for the 5 minutes before T (the minutes starting at
   T-5m … T-1m). Data comes from `/onchain/networks/solana/pools/{pool}/ohlcv/minute` with
   `token={mint}` and `currency=usd`.
2. A minute with no trades carries the previous close forward, if that close is at most 30 minutes old.
   Otherwise the pool is **stale** and invalid.
3. If any close in the window is more than 3x away from that pool's window median (up or down), it is a
   **spike**.
4. The pool's price is the median of its 5 closes. The price at T is the median across valid pools.
5. The spread is (max pool price - min pool price) / median.

## 4. No contest

A verdict is **NO CONTEST** (points go back to both sides) when any of these hold:

| Code | Condition |
|---|---|
| `insufficient_valid_pools` | fewer than 2 valid pools |
| `pool_spread` | valid pools disagree by more than 5% |
| `spike` | a spike inside the window in any pool |
| `data_unavailable` | candles still unavailable after 3 attempts within 30 minutes |
| `low_coverage` | (touch claims) fewer than 90% of minutes had a valid price |

## 5. Claim kinds

| Kind | Side A wins when |
|---|---|
| `above_at` | price at the deadline > threshold |
| `below_at` | price at the deadline < threshold |
| `touch_above` | the cross-pool median of some minute between lock and deadline > threshold |
| `touch_below` | the same, < threshold |
| `pct_change_by` | (price at deadline / price at start - 1) x 100 reaches the target (up or down) |
| `outperform` | token's % change from start to deadline > the other token's |

Equal is not above and not below. "Start" is the first full minute after lock.

## 6. Timing

Resolution runs 3 minutes after the deadline (minute candles take about a minute to appear; see
`docs/RESEARCH.md`). The scheduler is restart-safe: state lives in SQLite and every step is idempotent.

## 7. Dispute

Within 60 minutes of a verdict, the losing side can dispute once. Whistle fetches a second, independent
CoinGecko path, the aggregated coin price (`/coins/{id}/market_chart/range`), or the onchain simple
token price when the coin is not listed. If the second price is more than 5% away from the verdict's
deadline price, or is more than 60 minutes from the deadline, the verdict becomes **NO CONTEST**.
Otherwise it is **upheld**. A verdict is never flipped from one side to the other; the Solana program
enforces this too (`OutcomeFlip`).

## 8. What the language model may do

- Turn a message into a draft (token, kind, numbers, time) when the rule parser is not sure. The draft
  is then checked by code and every missing piece is asked about with buttons.
- Write the verdict sentence from the computed numbers. The sentence is rejected, and a template is
  used instead, if it contains any number that is not in the evidence (`src/core/explain.ts`).
