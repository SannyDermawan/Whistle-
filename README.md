# Whistle

**The AI referee for crypto price challenges in Telegram groups.** Whistle turns a loose sentence
("BONK tembus 0,00003 Jumat malam") into exact rules, locks the rules hash on Solana, settles at the
deadline from CoinGecko onchain data with a public proof page, and calls **no contest** when the data
is not clean enough to be fair.

Built for the CoinGecko x Superteam hackathon, track AI Agents, Long Tail. The whole project was
written during the hackathon (first commit 10 Dec 2026).

**Live:** https://whistle-six-woad.vercel.app · **Bot:** [@Whistle_Saypot_Bot](https://t.me/Whistle_Saypot_Bot) ·
**Demo video (2:46):** https://youtu.be/Quk-2FnEc5o · **A settled challenge:**
[proof page](https://whistle-six-woad.vercel.app/c/mxp3sidieded1d47) (the one in the video)

[![Watch the demo video](docs/screenshots/demo-video.jpg)](https://youtu.be/Quk-2FnEc5o)

![Landing page: the hero box runs the bot's own rule parser](docs/screenshots/landing.png)

## Try it in two minutes

- **In the browser:** type a claim such as `SOL above 250 Friday 20:00 WIB` in the box on the landing page.
  It shows the draft rules and the question the bot would ask. Nothing is sent.
- **In Telegram:** add [@Whistle_Saypot_Bot](https://t.me/Whistle_Saypot_Bot) to a group, send
  `/whistle SOL above 100 in 20 minutes`, answer its question if it asks one, and have a second account
  tap **Take the other side**. A challenge must be accepted at least 10 minutes before its deadline, so
  do that within 10 minutes. The verdict arrives a few minutes after the deadline, on its own.
- **From a terminal:** ask for a verdict on a deadline that has passed (use any time at least 3 minutes ago):

```bash
curl -X POST https://whistle-six-woad.vercel.app/api/resolve \
  -H 'content-type: application/json' \
  -d '{"token":"SOL","kind":"above_at","threshold":"60","deadline_utc":"2026-12-15T17:00:00Z"}'
```

## The story

Every crypto group has the same argument every week. Andi says BONK breaks $0.00003 by Friday night;
Budi says no. Friday comes, Andi posts a screenshot of a one-minute wick on a thin pool, Budi posts a
different chart, and nobody agreed what "breaks" or "Friday night" meant. They need a referee who fixes
the rules before the outcome is known and calls it from data both sides accept. Whistle is that
referee. Full story and build log: [docs/STORY.md](docs/STORY.md).

1. `/whistle BONK tembus 0,00003 Jumat malam` → Whistle asks at most three questions with buttons
   (time, time zone, "at the deadline or any time before?") and resolves BONK to its mint.
2. Someone taps **Take the other side** → pools are fixed, the rules are hashed and committed on Solana.
3. Three minutes after the deadline the agent settles on its own, posts the verdict and a proof page.
4. The losing side has 60 minutes to dispute; a second CoinGecko path can turn the verdict into no
   contest, never flip it.

Players use free weekly points. **No money changes hands between players.**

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

An Anchor program stores, per challenge, the SHA-256 of the rules, the verdict and the final verdict,
and enforces the referee's own rules on chain:

- a verdict cannot be recorded before the deadline (`BeforeDeadline`) or twice (`AlreadyDecided`);
- a final verdict can keep the outcome or make it no contest, never flip A to B (`OutcomeFlip`);
- community contest escrow: the organizer funds a vault; it pays out only after the contest is final
  (`NotFinal`) and never more than it holds (`InsufficientVault`).

| | |
|---|---|
| Program ID | `D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw` |
| Explorer (devnet) | https://explorer.solana.com/address/D6qmdhsTekEzAXVdfaGjd2pKaBbz1NvPKWWN56unamKw?cluster=devnet |
| Source | [anchor/programs/whistle/src/lib.rs](anchor/programs/whistle/src/lib.rs) |
| Tests | 13 LiteSVM tests in Rust + 14-step end-to-end test through the TypeScript client on a local validator |

> **Devnet status:** deployed on 10 Dec 2026 (deploy tx
> `3wm6usytcvnvXEAyVMn4RaGLBNyyGxiqFMevkF9z4rXoUkGr3yi2mjd1SWwDRDJqyFGNM2bhyPRY9wtZGa9qp3av`).
> Devnet no longer accepts new SBPF v0-v2 programs (SIMD-0500), so `scripts/program.sh deploy` builds
> SBPF v3; the LiteSVM tests keep using v0.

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

Plus 59 unit/integration tests (`npm test`), 13 Rust program tests, and 14 end-to-end chain checks.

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

## Screenshots

The bot posts the verdict in the group by itself, three minutes after the deadline:

![WhistleBot verdict message in a Telegram group](docs/screenshots/telegram-verdict.jpg)

Another real challenge settled on devnet, a close one: the claim was that SOL would be above $60, and it closed at $59.8597.

![Proof page with the verdict, prices and timeline](docs/screenshots/proof.png)

Every step and CoinGecko call behind the verdict can be replayed:

![VAR review: each recorded step, the pools and the Solana transactions](docs/screenshots/review.png)

## License

MIT
