# Evaluation

One command: `npm run eval` (offline, deterministic; fixtures are committed in `eval/fixtures/`).
Raw output: `eval/results.json`. Rebuild the historical fixtures from live CoinGecko data with
`npm run eval:build` (keyless works, about 15 minutes at the public rate limit).

No accuracy number below is estimated or invented; each one is a count from the run on 10 Dec 2026.
Where Whistle got something wrong, the case is listed.

## A. 30 historical challenges on real data

**Setup.** 6 Solana tokens (SOL, BONK, JUP, WIF, RAY, PYTH) x 5 past deadlines (5-9 Dec 2026, on the
hour, spread across the day in UTC). For each case:

- The engine settles from **pool minute candles** (`/onchain/.../pools/{pool}/ohlcv/minute`) of the pools
  Whistle's own rules pick, exactly as for a bot challenge.
- The **label** comes from a different CoinGecko path: the aggregated coin price
  (`/coins/{id}/market_chart/range`), point nearest the deadline (hourly for past dates).
- The threshold is set at a fixed offset from the label price: ±3% ("clear"), ±0.5% ("near the line")
  or +10% ("far"), and the claim kind alternates between above and below, so we know which side should win.

**Result: 28 of 30 agree with the independent label, 2 disagree, 0 no contest.**

| Bucket | Cases | Agree | Disagree | No contest |
|---|---|---|---|---|
| Clear (±3%) | 12 | 12 | 0 | 0 |
| Near the line (±0.5%) | 12 | 10 | 2 | 0 |
| Far (10%) | 6 | 6 | 0 | 0 |

The gap between the engine's deadline price (pool median) and the aggregated label price: median
0.19%, max 0.81%.

**The two disagreements.**

| Case | Claim | Threshold | Label price | Engine price | Gap |
|---|---|---|---|---|---|
| JUP-2 | above at deadline | $0.2094 | $0.20838 | $0.20979 | +0.67% |
| WIF-3 | above at deadline | $0.1222 | $0.12277 | $0.12177 | -0.81% |

Both are thresholds 0.5% from the label price, while the two data paths themselves differ by 0.67-0.81%
at that moment. These are not engine bugs: when a claim sits closer to the line than two honest data
sources agree with each other, "who won" depends on the source. Whistle's answer is to fix the source
in the rules before the outcome is known (pools, window, median) and show it on the proof page. A
dispute would **uphold** both verdicts, because the second path is within the 5% tolerance. We think
that is right for a referee, but it means a reader should not read 93% as "the truth"; it is agreement
between two CoinGecko paths, and it is weakest exactly where people argue most.

**Limitations, stated plainly.**

- Pools were chosen with **today's** pool list, not the list at each deadline (the public API has no
  historical pool list). For the 1-5 day window used here this is a small effect; the API response
  says so in `caveat`.
- 30 cases over 6 liquid tokens and 5 days is small. It shows the engine and the data path agree on
  clear cases; it does not show behaviour on very thin tokens.
- Labels for each token happen to fall on one side (SOL/JUP/RAY: claim fails; BONK/WIF/PYTH: claim
  holds) because kind and offset sign alternate together. Across the set it is 15 / 15.
- In an earlier, partial run (deadline at 03:07 WIB on 9 Dec) BONK came out **no contest**: two of its
  three pools had not traded for 37-42 minutes, past the 30-minute staleness limit. That is the rule
  working as written, but it shows that choosing pools by 24h volume can pick pools that are quiet at
  night. A v2 rule could rank pools by recent trade frequency.

## B. 20 ambiguous sentences

Does Whistle ask the right questions (in the right order), or refuse what it cannot referee fairly?
Expectations were written down first from what a careful human referee would ask (`eval/cases.ts`).
This set tests the rule parser only; the LLM parser was not evaluated because no LLM key was available
during the build.

| Run | Exact (all questions, in order) | Right first question or right refusal |
|---|---|---|
| First run | **17 / 20** | 17 / 20 |
| After fixes | **20 / 20** | 20 / 20 |

The three first-run failures and what changed:

1. "BONK below 0.00002 **by** tomorrow 21:00 WIB" — the parser read "by" as "at any time before" and
   asked nothing. "By" is genuinely ambiguous, so Whistle now asks. ("before", "anytime" still mean any
   time; "closes", "at the deadline" still mean at the deadline.)
2. "SOL **at least** 250 on Dec 14 18:00 SGT" — refused because "at least" was not recognised as
   "above". Added "at least / minimal / minimum" and "at most / maksimal / maximum".
3. "BONK above 0.00003 **yesterday** 20:00 WIB" — "yesterday" was ignored, so the deadline became
   today 20:00 and the challenge would have opened. Added "yesterday / kemarin", and the deadline is
   now validated as soon as date, time and zone are known, before any other question.

The 20/20 is on the same sentences the fixes were made for, so it is not an unbiased measure of new
sentences. The first-run number is the honest one for unseen phrasing.

## C. 5 manipulation cases

| # | Attack | Expected | Result |
|---|---|---|---|
| M1 | Fake MONERO/SOL pools with $1-1.9B reported liquidity at the top of SOL's pool list (a real case seen while building, see RESEARCH.md) | not chosen | pass: excluded as "paired with an untrusted asset"; real SOL/USDC and SOL/USDT pools chosen |
| M2 | One pool printed a 4x close for one minute inside the window | no contest | pass: `spike` (4.16x) |
| M3 | One pool pushed 8% above the other for the whole window | no contest | pass: `pool_spread` (8.00% > 5%) |
| M4 | Thin $8k pool with a pushed price and fake volume | not chosen | pass: excluded on liquidity |
| M5 | Two of three pools stopped trading two hours before the deadline | no contest | pass: `insufficient_valid_pools` |

**5 / 5 handled.** These are synthetic candle series built to match each attack; M1's pool data
mirrors the real response we saw. What they do not cover: an attacker who moves **all** pools
consistently for the whole 5-minute window with real money. Whistle cannot and does not try to tell
that apart from a real price move; the window median and the 3-pool requirement only raise its cost.

## D. Number guard

The LLM may only write the verdict sentence. A faithful sentence ("closed at $0.0000019092, under the
$0.000002 line, 3 pools within 1.02%") is accepted; one adding "about 4.5% under the line, after a 12%
drop this week" is rejected (4.5% and 12% are not in the evidence), and the template sentence is used
instead. Also covered by unit tests in `tests/explain.test.ts`.

## Other checks

| Check | Result |
|---|---|
| Unit and integration tests (`npm test`) | 47 / 47 |
| Rust program tests with LiteSVM (`scripts/program.sh test`) | 13 / 13 |
| End-to-end through the TS client on a local validator (`npm run test:program`) | 14 / 14, incl. decide before deadline fails, decide twice fails, pay more than the vault fails, pay before final fails |
| Live run on a local validator | a challenge locked at 02:42 UTC with deadline 02:53 was settled by the agent loop alone at 02:56:19 (deadline + 3 min) and its verdict hash committed on chain |

## LLM cost

$0.00 so far: no LLM key was configured during the build, so every parse used the rule parser and
every verdict used the template sentence. With a key, each challenge is capped at 4 calls and the day
at `LLM_DAILY_BUDGET_USD` (default $2); spend is shown on `/status`.
