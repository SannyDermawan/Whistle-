<div align="center">
  <img src="app/icon.svg" alt="Whistle" width="84">
  <h1>Whistle</h1>
  <p><strong>The AI referee for crypto price calls in Telegram.</strong></p>
  <p>It turns a loose sentence into exact rules, locks them on Solana, settles the result from CoinGecko onchain data, and gives everyone a public proof page.</p>
  <p>
    <a href="https://whistle-six-woad.vercel.app"><strong>Live app</strong></a>
    &nbsp;|&nbsp;
    <a href="https://youtu.be/Quk-2FnEc5o"><strong>Demo video (2:46)</strong></a>
    &nbsp;|&nbsp;
    <a href="https://t.me/Whistle_Saypot_Bot"><strong>Telegram bot</strong></a>
    &nbsp;|&nbsp;
    <a href="#on-chain-proof"><strong>On-chain proof</strong></a>
    &nbsp;|&nbsp;
    <a href="https://explorer.solana.com/address/D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw?cluster=devnet"><strong>Program on devnet</strong></a>
    &nbsp;|&nbsp;
    <a href="#testing-guide-for-judges"><strong>Try it</strong></a>
    &nbsp;|&nbsp;
    <a href="https://x.com/saypotsan"><strong>X</strong></a>
  </p>
  <p>
    <img alt="CoinGecko API" src="https://img.shields.io/badge/CoinGecko_API-onchain_data-8DC63F?style=for-the-badge&logo=coingecko&logoColor=white">
    <img alt="Solana devnet" src="https://img.shields.io/badge/Solana-devnet-9945FF?style=for-the-badge&logo=solana&logoColor=white">
    <img alt="Anchor 1.2" src="https://img.shields.io/badge/Anchor_1.2-1E1E1E?style=for-the-badge">
    <img alt="Telegram bot" src="https://img.shields.io/badge/Telegram-bot-26A5E4?style=for-the-badge&logo=telegram&logoColor=white">
    <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white">
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
    <img alt="59 unit and integration tests" src="https://img.shields.io/badge/Unit_59_tests-6E9F18?style=for-the-badge">
    <img alt="13 program tests" src="https://img.shields.io/badge/Program_13_tests-F2682D?style=for-the-badge">
    <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge"></a>
  </p>
</div>

<a href="https://youtu.be/Quk-2FnEc5o"><img src="docs/screenshots/demo-video.jpg" alt="Whistle in four steps: chat, exact rules, locked on Solana, verdict. Click to watch the demo video" width="100%"></a>

<img src="docs/screenshots/demo.gif" alt="A real challenge in a Telegram group: the command, the rules card, the rules hash on Solana, the verdict message and the proof page" width="100%">

*A real challenge in a real Telegram group, cut for time. Click the image above for the full video.*

| Live on Solana devnet | Tested | The AI never picks the winner |
|---|---|---|
| A bot, a web app and an [Anchor program](https://explorer.solana.com/address/D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw?cluster=devnet). Real challenges settled end to end ([proof](#on-chain-proof)) | 59 unit and integration tests, 13 Rust program tests, 14 end-to-end chain checks, and an [evaluation](#evaluation) on real CoinGecko data | Fixed code computes every verdict. The language model only structures messages and writes sentences, and a sentence with an invented number is thrown out |

| Deployment | |
|---|---|
| Live app | https://whistle-six-woad.vercel.app ([health](https://whistle-six-woad.vercel.app/api/health), [status](https://whistle-six-woad.vercel.app/status)) |
| Telegram bot | [@Whistle_Saypot_Bot](https://t.me/Whistle_Saypot_Bot) |
| Network | Solana devnet |
| Program ID | [`D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw`](https://explorer.solana.com/address/D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw?cluster=devnet) |
| Deploy transaction | [`3wm6usyt…9qp3av`](https://explorer.solana.com/tx/3wm6usytcvnvXEAyVMn4RaGLBNyyGxiqFMevkF9z4rXoUkGr3yi2mjd1SWwDRDJqyFGNM2bhyPRY9wtZGa9qp3av?cluster=devnet) · 10 Dec 2026 |
| Program source | [`anchor/programs/whistle/src/lib.rs`](anchor/programs/whistle/src/lib.rs) |
| Market data | CoinGecko API (GeckoTerminal onchain pools) |
| Hosting | Vercel, Turso, one scheduler call per minute |
| Demo video | https://youtu.be/Quk-2FnEc5o |

---

## The problem

Every crypto group has this argument every week. Andi says BONK breaks $0.00003 by Friday night, Budi says no. Friday comes and they still disagree.

- **Nobody fixed the rules.** What counts as "breaks"? Which pool? What time is "Friday night"?
- **Everyone has a different chart.** One posts a one-minute wick on a thin pool, the other posts another pool's close.
- **Long-tail tokens are easy to push.** Thin liquidity and fake pools make a single price source unsafe.
- **Nobody neutral makes the call.** A screenshot proves nothing, and an admin has friends.

## The solution

| Problem | How Whistle handles it |
|---|---|
| Vague claims | Asks at most three questions with buttons (time, time zone, "at the deadline or any time before?") and resolves the ticker to its mint |
| Rules changed afterwards | The rules and up to 3 pools are fixed when the other side accepts, and their SHA-256 is written to Solana |
| Different charts | One published price rule: the median of 5 one-minute closes per pool, then the median across pools |
| Fake or pushed pools | Liquidity and price checks at lock; outliers and disagreement are checked again at settlement |
| Data not clean enough | Calls **no contest** instead of guessing |
| "I don't agree" | 60 minutes to dispute. A second CoinGecko path can turn the verdict into no contest, never flip it |
| Can I trust the page | Every CoinGecko call is logged with its endpoint, time and SHA-256, next to the Solana transactions |

## How it works

1. **Claim.** `/whistle BONK tembus 0,00003 Jumat malam`, in English or Indonesian. Whistle drafts the exact rules and asks about what is missing.
2. **Lock.** Someone taps **Take the other side**. The pools are fixed, the rules are hashed, and the hash goes on chain.
3. **Settle.** Three minutes after the deadline the agent wakes up on its own, reads the candles, computes the price and posts the verdict.
4. **Prove.** The group gets a public proof page. The losing side has 60 minutes to dispute, then the verdict is final.

Players use free weekly points with no cash value. **No money changes hands between players.**

```mermaid
flowchart LR
  D[Draft] -->|questions answered| O[Open]
  O -->|other side accepts, rules hash on Solana| L[Locked]
  O -->|nobody accepts| X[Expired]
  L -->|deadline + 3 min| V[Decided]
  L -->|data not clean| N[No contest]
  V -->|60 min, no dispute| F[Final]
  V -->|dispute, second path disagrees| N
```

| The verdict in Telegram | The proof page |
|---|---|
| <img src="docs/screenshots/telegram-verdict.jpg" alt="WhistleBot verdict message in a Telegram group" width="100%"> | <img src="docs/screenshots/proof.png" alt="Proof page with the verdict, prices and timeline" width="100%"> |
| Posted by the bot three minutes after the deadline, with the price from each pool. | A close one, played by two demo accounts on live CoinGecko data and devnet: the claim was SOL above $60 and it closed at $59.8597. |

| Replay of the evidence | Landing page |
|---|---|
| <img src="docs/screenshots/review.png" alt="VAR review: each recorded step, the pools and the Solana transactions" width="100%"> | <img src="docs/screenshots/landing.png" alt="Landing page: the hero box runs the bot's own rule parser" width="100%"> |
| Every step and CoinGecko call behind the verdict can be replayed. | Type a claim and the bot's own parser shows the rules it would propose. |

---

## On-chain proof

**The challenge in the video:** [SOL above $56 at 02:54 WIB](https://whistle-six-woad.vercel.app/c/mxp3sidieded1d47). It closed at $56.3172 across 3 pools, so the claim held.

| Step | Transaction |
|---|---|
| Rules locked, hash `b9df09e8b472…` | [`5NXAFp5T…KjM8M1`](https://explorer.solana.com/tx/5NXAFp5TQwdB9LSLW7XpxgvECFq1Hts1u4uMCn8diuYZrWn1xkLuGu3Q3XpWdX56zjHHfhAVyZ4R7ztDRXKjM8M1?cluster=devnet) |
| Verdict recorded, hash `0949887fb152…` | [`37CaBiB1…A7tcRw`](https://explorer.solana.com/tx/37CaBiB1SqMnvbcgpCj3UUbu8tAsAkRs6Cx1WMX3hTjpRThuvZ3LJYNhAueRZGEuMPV1DxkV1LuChVkJXoA7tcRw?cluster=devnet) |

**A challenge through all three steps:** [SOL above $100](https://whistle-six-woad.vercel.app/c/mxp07afz9f177f94). The claim was "at any minute before the deadline"; the price stayed near $56.42, so the other side won.

| Step | Transaction |
|---|---|
| Rules locked, hash `a63d9c96c137…` | [`5ED5L2Wz…Eay5fn`](https://explorer.solana.com/tx/5ED5L2WzTGwi9QXoMvfhM6LjgNNBn5AydosEgX7s3jp26MLRbJS1hR3tPWXbAJci5dKz4pDzrRX5QvRy3LEay5fn?cluster=devnet) |
| Verdict recorded, hash `466f3aff5f81…` | [`4pop7kij…mUJCDg`](https://explorer.solana.com/tx/4pop7kijZWMfUHD4isMtrHdeFBvvZopppW9mcgKmYasm5oZvbf8x4x9bDAPgF7tQ8mv5WxmgTrrS6sxM5xmUJCDg?cluster=devnet) |
| Final after the dispute window, hash `71df2984dd23…` | [`3zALTd5f…yGRTQs`](https://explorer.solana.com/tx/3zALTd5ff5DjdD1qu2d5vLkKGAm5jMztiXUjY7ta4p8RgTToWfAKTF3zBpw9WttiSzeaBD92mbwjAHYyjnyGRTQs?cluster=devnet) |

Compare the rules hash on a proof page with the instruction data of its lock transaction: they match, and the lock is dated before the deadline.

## Testing guide for judges

No account is needed for 1, 2 and 4.

1. **See a settled challenge:** open the [proof page from the video](https://whistle-six-woad.vercel.app/c/mxp3sidieded1d47) and follow its Solana links.
2. **In the browser:** type `SOL above 250 Friday 20:00 WIB` in the box on the [landing page](https://whistle-six-woad.vercel.app). It shows the draft rules and the question the bot would ask. Nothing is sent.
3. **In Telegram:** add [@Whistle_Saypot_Bot](https://t.me/Whistle_Saypot_Bot) to a group, send `/whistle SOL above 100 in 20 minutes`, answer its question if it asks one, and have a second account tap **Take the other side**. Do that within 10 minutes: a challenge must be accepted at least 10 minutes before its deadline. The verdict arrives a few minutes after the deadline, on its own.
4. **From a terminal:** ask for a verdict on a deadline that has passed (any time at least 3 minutes ago):

```bash
curl -X POST https://whistle-six-woad.vercel.app/api/resolve \
  -H 'content-type: application/json' \
  -d '{"token":"SOL","kind":"above_at","threshold":"60","deadline_utc":"2026-12-15T17:00:00Z"}'
```

---

## How the CoinGecko API is used

All market data comes from CoinGecko. Every call is recorded in the challenge's evidence log
(endpoint, parameters, time, HTTP status, SHA-256 of the response body) and shown on the proof page.

| Step | Endpoint | Why |
|---|---|---|
| Symbol → mint | `/search`, `/coins/list?include_platform=true`, `/onchain/search/pools` | "BONK" is a ticker, not an asset. Listed coins with real liquidity win; look-alikes trigger a question. |
| Pool choice at lock | `/onchain/networks/solana/tokens/{mint}/pools` | Candidate pools with liquidity, 24h volume and price |
| Price sanity at lock | `/onchain/simple/networks/solana/token_price/{mint}` | Pools priced more than 5% away from this are rejected (fake pools) |
| Settlement | `/onchain/networks/solana/pools/{pool}/ohlcv/minute?token={mint}&currency=usd` | One-minute closes for each locked pool around the deadline |
| Dispute (second path) | `/coins/{id}/market_chart/range` (or onchain simple price for unlisted tokens) | An independent aggregated price to check the verdict against |

Works with a Pro/Analyst key (`COINGECKO_PLAN=pro`), a Demo key, or keyless (public GeckoTerminal API,
about 10 calls/min). The client throttles per plan, retries 429/5xx with backoff, and caches
historical candles. Attribution ("Data by CoinGecko API") is on every verdict message and proof page.
What we verified live, including where the brief's assumptions did not hold: [docs/RESEARCH.md](docs/RESEARCH.md).

## How Solana is used

The Anchor program stores, per challenge, the SHA-256 of the rules, the verdict and the final verdict. It also limits what the referee itself can do:

| Rule enforced on chain | Error |
|---|---|
| No verdict before the deadline | `BeforeDeadline` |
| No second verdict | `AlreadyDecided` |
| A final verdict keeps the outcome or makes it no contest, never flips the winner | `OutcomeFlip` |
| A contest prize is paid only after the contest is final | `NotFinal` |
| The vault never pays more than it holds | `InsufficientVault` |

```rust
lock_challenge(challenge_id, terms_hash, deadline)        // rules hash, before the deadline
decide(verdict_hash, outcome)                             // referee only, once, after the deadline
finalize(final_hash, outcome)                             // same outcome or no contest
create_contest(contest_id, terms_hash, deadline, referee) // organizer
fund_contest(amount)                                      // prize into the vault
finalize_contest(verdict_hash) / pay(amount)              // referee only
```

Devnet no longer accepts new SBPF v0-v2 programs (SIMD-0500), so `scripts/program.sh deploy` builds SBPF v3; the LiteSVM tests keep using v0.

## Architecture

```mermaid
flowchart LR
  TG[Telegram group] -- webhook --> BOT[Bot]
  WEB[Web app and proof pages] --> DB[(Turso / libSQL)]
  API[Resolution API and MCP] --> ENG
  CRON[Scheduler, every minute] --> AG[Agent loop]
  BOT --> AG
  BOT -. parse, optional .-> LLM[Language model]
  AG --> ENG[Deterministic engine, rule v1]
  ENG -- search, pools, OHLCV --> CG[(CoinGecko API)]
  AG --> DB
  AG -- rules, verdict and final hashes --> SOL[Whistle program on Solana]
```

- **Code decides.** The engine is deterministic and versioned; the same candles always give the same verdict.
- **The language model is optional.** Without one, the rule parser and template text do the same job.
- **The agent runs by itself.** A per-minute scheduler settles, finalizes and retries. Nobody presses a button.

## Resolution rules v1

Short version (full text: [docs/RULES.md](docs/RULES.md)):

- **Price at T** = per pool, the median of the 5 one-minute closes before T (a minute without trades
  carries the last close, at most 30 minutes old); then the median across up to 3 pools.
- **Pools** are fixed at lock: paired with SOL/USDC/USDT, ≥ $50k liquidity, within 5% of CoinGecko's
  aggregated price, highest 24h volume first.
- **No contest** if fewer than 2 valid pools, pools disagree by more than 5%, a close in the window is
  more than 3x the window median, or data is unavailable after 3 tries in 30 minutes.
- **Equal is not above.** Kinds: above/below at the deadline, touch above/below any minute, % change,
  outperform another token.
- **Dispute** within 60 minutes: second CoinGecko path more than 5% away → no contest; never flipped.
- The language model never decides. It may structure a message into a draft, and write the verdict
  sentence, which is rejected if it contains a number not in the evidence.

## Evaluation

One command, offline and deterministic (fixtures are committed): `npm run eval`.
Details, every case and every failure: [docs/EVAL.md](docs/EVAL.md).

| Set | Result |
|---|---|
| 30 historical challenges on real CoinGecko data, labelled from an independent CoinGecko path | 28/30 agree; both misses are thresholds 0.5% from the price, where the two data paths differ by 0.7-0.8% |
| 20 ambiguous sentences: does Whistle ask the right questions or refuse? | 17/20 on the first run, 20/20 after fixing the three failures it found |
| 5 manipulation cases (fake pools, wick, pushed pool, thin pool, stale pools) | 5/5 handled |
| Number guard: explanation with invented numbers | rejected |

## Tests

| Suite | Command | Result |
|---|---|---|
| Unit and integration | `npm test` | 59 passed |
| Anchor program (LiteSVM) | `bash scripts/program.sh test` | 13 passed |
| Challenge on a local validator, through the TypeScript client | [`anchor/tests/program.test.ts`](anchor/tests/program.test.ts) | 14 checks passed |
| Community contest on a local validator | `scripts/contest-e2e.ts` | passed |
| x402 payment on a local validator | `scripts/x402-e2e.ts` | 8 checks passed |

## Community contests

A project or group admin runs a free "guess the price" contest with a prize they fund themselves.
Members never pay and never deposit anything.

1. Admin in the group: `/contest JUP Sunday 20:00 WIB prize 0.5 SOL`. Whistle picks the pools, fixes
   the rules (closest guess wins, ties go to the earliest entry, entries close 60 minutes before the
   deadline) and hashes them.
2. The organizer opens `/k/<id>` and signs one transaction in Phantom or Solflare that creates the
   contest on Solana with that rules hash and deposits the prize into the program's vault. Whistle
   opens entries only after reading the account back: right hash, Whistle as referee, enough funds.
3. Members: `/guess 0.92` (one guess each, a linked wallet is required so the prize can be paid).
4. Three minutes after the deadline the price is computed with rule v1. Entrants can dispute within
   60 minutes (second CoinGecko path). Then Whistle commits the result hash on chain and the escrow pays
   the closest guess. No contest or no entries: the escrow refunds the organizer.

Tested end to end on a local validator with real CoinGecko data: `scripts/contest-e2e.ts`.

## Business model

Players never pay. Revenue comes from the people who run things (planned pricing, not billed during the hackathon):

- **Community contests** ($49/contest): a project runs "guess the price" for its members; the prize
  sits in the Solana escrow and pays out only after a final verdict.
- **Resolution API and MCP** ($0.02/verdict, first 500/month free): apps and agents ask Whistle to
  settle a price claim and get the verdict with evidence. `POST /api/resolve`, MCP tools `resolve`,
  `get_verdict`, `rules`.
  Agents can pay per call with **x402** (v2, `exact` scheme on Solana): an unpaid call gets `402` and
  a `PAYMENT-REQUIRED` header; the client signs one USDC transfer, Whistle co-signs as fee payer and
  settles it, then returns the verdict with `PAYMENT-RESPONSE`. The payment memo is a hash of the
  request body, so one payment buys exactly one request; replays are refused; if the verdict fails
  after settlement the same request is free on retry. Enabled with `X402_ENABLED=1`, test networks
  only. Tested end to end on a local validator (`scripts/x402-e2e.ts`, 8 checks).
- **Group Pro** ($9/month): seasons, admin point budgets, templates, exports.

---

## Built during the hackathon

Built for the CoinGecko x Superteam hackathon, AI Agents track, Long Tail. The first commit is from 10 December 2026 and the full history is in this repo. [docs/STORY.md](docs/STORY.md) has the full story and a build log, including what failed.

## Limitations

- **Devnet only.** The program is unaudited and has never been on mainnet.
- **One referee key.** The program limits what the referee can do, but it does not check prices itself. Trust comes from the published rules and the logged evidence, which anyone can check.
- **One data provider.** Both the verdict and the dispute check use CoinGecko, through two different data paths.
- **Thresholds very close to the price** can differ between those two paths. Both misses in the evaluation are of this kind.
- **Contests and x402 payments** are tested on a local validator, not yet with real users. Pricing is planned, nothing is billed.

## Roadmap

- Run community contests with a first partner group.
- More than one referee key, so no single key can record a verdict.
- An external audit before any mainnet deployment.
- Group Pro: seasons, templates and exports.

## Setup

Requirements: Node.js 22.13+. Storage is libSQL: a local file by default, Turso when hosted. For the program: Rust 1.89, Solana CLI
and Anchor 1.2 (built under WSL here; see `scripts/program.sh`).

```bash
npm install
cp .env.example .env        # fill in what you have; everything is optional except the bot token for Telegram
npm test                    # unit + integration tests
npm run eval                # evaluation report
npm run dev                 # web on http://localhost:3000
npm run agent               # scheduler loop + Telegram bot (if TELEGRAM_BOT_TOKEN is set)
npm run mcp                 # MCP server on stdio
npx tsx scripts/seed-demo.ts --final   # a settled demo challenge from real CoinGecko data
```

Production, two options with the same code:
- **Hosted, nothing left running (Vercel + Turso + a per-minute cron).** Telegram talks to a webhook
  route and an external scheduler calls `/api/cron`. All free tiers. Step by step: [docs/DEPLOY.md](docs/DEPLOY.md).
- **Self-hosted.** `npm run build && npm start` runs the web server and the agent (polling) side by side.
Telegram: create the bot with @BotFather, keep **privacy mode on** (Whistle only reads commands,
mentions and button taps), add it to a group, then `/tz WIB` and `/whistle ...`.

Privacy: Whistle stores only the Telegram user ID, username, and the challenge text.

### Environment

The language model is optional and pluggable: `ANTHROPIC_API_KEY` (Claude) or `GROQ_API_KEY` (Groq free tier,
default model `openai/gpt-oss-120b`, recorded at $0). With neither, the rule parser and template text are used.
`npx tsx scripts/llm-probe.ts` checks the configured provider.

See [.env.example](.env.example). Secrets (bot token, CoinGecko key, LLM key, Solana secret key) are
read from the environment only and never logged.

## Repository map

| Path | What |
|---|---|
| `src/core/` | Rules, terms, the deterministic engine, dispute check, number guard, CoinGecko client, pool selection |
| `src/agent/` | State machine (draft → clarify → open → locked → decided → final), parser, LLM wrapper with budget, points, scheduler, community contests (`contest.ts`) |
| `src/bot/` | Telegram bot (grammY), message cards, community contest commands |
| `src/solana/` | Program client |
| `src/mcp/` | MCP server |
| `src/x402/` | x402 v2 payment gate for the Resolution API (verifier, settlement, client) |
| `app/` | Next.js web: landing, proof page, contest page (`/k/<id>`), leaderboard, status, docs, pricing, wallet link, API routes |
| `anchor/` | Anchor program and tests |
| `eval/` | Evaluation harness and fixtures |
| `docs/` | Research notes, rules, story, evaluation |

## License

MIT, see [LICENSE](LICENSE).
