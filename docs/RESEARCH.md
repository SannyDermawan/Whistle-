# Research notes (day 1, 10 Dec 2026)

Checked live on 10 Dec 2026 before writing code. Where this differs from the PRD
("Whistle-LongTail-AIAgents-PRD.pdf", 9 Dec), the live check wins and the
difference is listed in **Differences from the PRD**.

## Sources

| What | Link |
|---|---|
| AI Agents track (rules, judging, prizes, submission) | https://superteam.fun/earn/listing/long-tail-ai-agents-with-coingecko-data |
| Long Tail hackathon page | https://superteam.fun/earn/hackathon/long-tail |
| Long Tail Builder Kit | https://faint-thicket-5vqq.here.now/ (source: github.com/cg-growth/content/tree/main/hackathon-kits/long-tail-builder-kit) |
| CoinGecko docs index | https://docs.coingecko.com/llms.txt |
| Demo / keyless endpoint list | https://docs.coingecko.com/demo/reference/endpoint-overview.md |
| Pool OHLCV reference | https://docs.coingecko.com/demo/reference/pool-ohlcv-contract-address.md |
| Attribution guide | https://brand.coingecko.com/resources/attribution-guide |

## Track rules that matter for Whistle

- Built during the hackathon (from 1 Dec). One project, one track.
- CoinGecko API data must be a core part of the product.
- Must use Solana: onchain data, a wallet connection, a signed transaction, a payment or a Solana program.
- **Never commit API keys. Leaked keys or fabricated results remove the entry.**
- Submission: live app/demo link (or repo if no UI), public GitHub repo, demo video up to 3 minutes,
  README with setup + `.env.example`, "How CoinGecko API is used", "How Solana is used", 2-4 screenshots/GIFs.
- CoinGecko data must be attributed wherever it is shown ("Data by CoinGecko API").
- Not considered: mock-ups, concept videos, projects that mention CoinGecko without meaningful use,
  a Builder Kit recipe with a new skin.
- Judging: Usefulness, CoinGecko data at work, Execution (runs end to end from the README),
  Solana integration, Design and demo. Track lens: **does it act reliably on its own, and are its
  answers grounded in data?**
- Deadline 15 Dec 2026 23:59 UTC (16 Dec 06:59 WIB). Winners 22 Dec.
- Prizes: 1st $3,000 USDC + Lite 1 yr, 2nd $2,000 + Lite, 3rd $1,250 + Lite, 4th-5th Analyst 1 yr.
- Free Analyst key: access form (https://tally.so/r/4arjxO) by **12 Dec 23:59 UTC** (13 Dec 06:59 WIB). Needs an Earn profile.
- Submissions on the track page: **356** on 10 Dec (295 on 8 Dec per the PRD).

## Builder Kit recipe for this track ("24/7 market agent")

A wallet-holdings news/insights agent: reads `/news`, `/insights`, trending, top movers and wallet
balances, then writes a brief that cites each number's call id. Whistle shares only the
"every number cites its data" principle. It does not use the recipe's code, endpoints
(news/insights/wallet balances) or product shape. Whistle is a referee that settles
pre-agreed rules, with anti-manipulation checks, a dispute path and onchain commitments.

## Competition seen on GitHub (10 Dec)

Most public entries are token scouts / risk radars / daily briefs / due-diligence agents
(e.g. long-tail-agent, tailwatch-sentinel, longtail-radar, long-tail-scout, detective-token).
Closest in spirit: **midomek/backtest-referee** — freezes a *backtest rule* hash on Solana (memo)
before testing, then gives PASS/FAIL/INCONCLUSIVE. Different user and job (strategy validation,
single user) but the same "freeze rule, then judge" pattern. Whistle must lean on what it does not do:
two parties in a Telegram group, clarification of loose language, multi-pool anti-manipulation,
"no contest", disputes with a second data path, points/leaderboard and funded community contests
with an escrow program. No resolver/referee for social price challenges was found.

## CoinGecko API: what was verified

All calls below were made live on 10 Dec.

| Need | Endpoint | Plan (live check) | Notes |
|---|---|---|---|
| Find a coin by text | `/search?query=` | **Keyless works** | Returns coins with id, symbol, market cap rank. |
| Coin → Solana mint | `/coins/{id}` (`platforms.solana`) | Keyless / Demo | Maps a listed coin to its mint. |
| Long-tail token by symbol | `/onchain/search/pools?query=&network=solana` | Demo+ | Returns pools whose base token matches; fake look-alikes appear (e.g. a "BONK / SOL" pool on another mint with $13k liquidity). |
| Token pools | `/onchain/networks/solana/tokens/{mint}/pools` | **Demo+** (keyless returns 401) | Default sort `h24_volume_usd_liquidity_desc`. |
| Minute candles | `/onchain/networks/solana/pools/{pool}/ohlcv/minute` | **Demo+** | `aggregate` 1/5/15, `limit` ≤ 1000, `before_timestamp`, `token=` (which side), `currency=usd`, `include_empty_intervals`. |
| Current aggregated token price | `/onchain/simple/networks/solana/token_price/{mint}` | Demo+ | |
| Historical aggregated price | `/coins/{id}/market_chart/range` | Keyless / Demo | A 1-hour range 3 days ago returned **one hourly point**. |
| Token metadata | `/onchain/networks/solana/tokens/{mint}/info` | Demo+ | Name, symbol, `coingecko_coin_id`, gt_score, authorities. |

The same onchain data is served without a key by GeckoTerminal's public API
(`https://api.geckoterminal.com/api/v2`, CoinGecko's onchain product, ~30 calls/min).
Whistle's client supports three modes: `pro` (Analyst key, `pro-api.coingecko.com`),
`demo` (`api.coingecko.com` + `x-cg-demo-api-key`) and `public` (keyless, for local
development only). The evidence log records the exact base URL used for every call.

### Data lag (open question in the PRD)

On a busy pool (SOL/USDC, Orca) at 01:38:56 UTC the 01:38 candle (still forming) was already
returned. **Minute candles appear within about one minute.** A 3-5 minute settle delay is ample;
Whistle waits 3 minutes after the deadline (configurable per rule version) and retries.

### Candles are sparse on long-tail pools

Minutes without swaps are skipped by default. On BONK's top pool (Meteora, ~$183k liquidity),
the last 10 candles spanned 01:20 back to 23:49 the previous day: **most minutes have no candle.**
The PRD rule "a pool is valid only with ≥3 of 5 candles in the window" would turn most long-tail
challenges into NO CONTEST. Rule v1 therefore carries the last trade forward and checks staleness
instead (see `docs/RULES.md`).

### "Top pools by liquidity" can be manipulated (real example)

`/tokens/So111…112/pools` (wrapped SOL) returned as its top three pools **MONERO / SOL** pools on
Raydium CLMM reporting **$1.0-1.9 billion** of "liquidity" and a base price of $279-303, while
SOL/USDC on Orca had $14.6M liquidity and SOL at $60.82. Choosing pools by `reserve_in_usd`
alone would hand control to anyone who can mint a token and pair it. Whistle picks pools at lock time
only if (a) the challenged token is one side and the other side is a trusted quote asset
(SOL, USDC, USDT), (b) liquidity ≥ $50k, and (c) the pool's price for the token is within 5% of
CoinGecko's aggregated onchain price. This case is in the evaluation set.

### Symbol → mint (open question in the PRD)

Best path found: `/search` (listed coins, ranked) → `/coins/{id}` for `platforms.solana`, then
`/onchain/search/pools` for unlisted long-tail tokens. Duplicates are common ("BONK" on another mint).
Rule: a listed coin with a Solana mint wins automatically only when every other exact-symbol candidate
has < $10k liquidity; otherwise Whistle asks with buttons showing name, short mint and liquidity.

## Differences from the PRD (please review)

1. **Onchain endpoints are not paid-only.** The Demo plan includes token pools, pool minute OHLCV,
   onchain simple price and token info. Keyless calls are refused (401) on `/onchain/*`.
2. **"≥3 of 5 candles" validity rule is replaced** by carry-forward + staleness (sparse candles).
3. **Pool choice is not "top 3 by liquidity"**: trusted quote, liquidity floor and price-sanity filters
   (real fake-pool example above).
4. **Second data path historical resolution is hourly** on `market_chart/range` for older ranges.
   The dispute check uses the nearest point within ±60 minutes, recorded with its time gap.
5. Analyst access form deadline is 12 Dec 23:59 UTC (= 13 Dec 06:59 WIB) — same as PRD.
6. Submissions: 356 on 10 Dec.

## Environment and accounts found on this machine

- Node 24, npm 11, git. Rust 1.99, Solana CLI 4.1.2, Anchor 1.2.1 inside WSL Ubuntu.
- No CoinGecko key, no LLM key and no Telegram bot token in the environment. The code reads them
  from `.env`; until they exist the agent runs on the keyless public path and a rule-based parser,
  and says so in `/status` and in `docs/EVAL.md`.
