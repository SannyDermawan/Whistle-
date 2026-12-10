# The story

## The argument

It is Wednesday night in a Telegram group called Degen Jaksel. Andi posts: "BONK tembus 0,00003
Jumat malam." Budi replies: "No way." The group picks sides. Friday comes. BONK touched 0.00003 for one
minute on one small pool at 19:40, then closed at 0.0000287. Andi posts a screenshot of the wick. Budi
posts a screenshot of a different chart. Nobody agreed what "tembus" meant, which pool counts, or
which "malam" it was. The argument lasts longer than the trade would have.

Every crypto group has this argument every week. The people in it are not short of opinions or
charts. They are short of a referee: someone who pins down the rules before the outcome is known and
then calls it from data both sides accept.

## What Whistle does

Whistle is that referee, as a Telegram bot.

1. **Clarify.** Andi types `/whistle BONK tembus 0,00003 Jumat malam`. Whistle asks at most three
   questions with buttons: "What time Friday?", "Which time zone?", "Above at 20:00 exactly, or any
   time before?" It resolves BONK to its mint address, not just the ticker.
2. **Lock.** Whistle posts a rules card. Budi taps "Take the other side". At that moment Whistle picks
   the pools the challenge will be settled on, hashes the rules, and writes the hash to a Solana
   program. Nobody can change them after.
3. **Settle.** Three minutes after the deadline, Whistle pulls one-minute candles from CoinGecko's
   onchain data for those pools, takes the median, and posts the verdict with a proof page: every API
   call, every number, the rules, and the Solana transactions.
4. **No contest** when the data is not good enough: pools that disagree, a one-minute wick, a pool
   that stopped trading. A referee that sometimes says "I can't call this fairly" is more trustworthy
   than one that always picks a winner.
5. **Dispute.** The loser has an hour to dispute. Whistle checks a second CoinGecko data path. It can
   turn a verdict into no contest; it never flips it.

Players use free weekly points, not money. The group gets a leaderboard.

## Why the AI is on a short leash

A language model is good at reading "tembus 0,00003 Jumat malam" and bad at being an impartial judge.
So Whistle uses it only to structure the message and to write the final sentence. The verdict is
computed by deterministic code under a versioned rulebook, and any number the model writes that is
not in the evidence log gets the sentence thrown out.

## Who pays

Players never pay. Communities pay to run price-prediction contests whose prizes sit in a Solana
escrow that only releases after a final verdict. Apps and agents pay per verdict through the
Resolution API and MCP server. Groups can upgrade to Pro for seasons and admin tools.

## The second story: a community quiz

A DePIN project wants to run "Guess our token price on launch day + 7". Today an admin collects
guesses in a form and announces a winner from a screenshot. With Whistle the organizer funds the prize
into escrow, members enter for free in the group, and the escrow pays the closest guess after the
verdict is final. If the data is bad, the prize goes back to the organizer.

## Build log

- **Day 1 (9-10 Dec 2026).** Research: read the brief end to end, verified every CoinGecko endpoint
  live, found that minute candles are sparse for long-tail tokens (so "at least 3 of 5 candles" from
  the brief would make most tokens unrefereeable; replaced with carry-forward + staleness), found the
  fake MONERO/SOL pools (so pool choice needs a price sanity check), and measured candle lag (~1 min).
  Built the engine, the CoinGecko client, the Anchor program (13 LiteSVM tests), the Telegram bot, the
  scheduler, the proof page and the Resolution API + MCP server.
- **Evaluation, first run.** The rule parser got 17 of 20 ambiguous sentences right. It treated "by
  tomorrow" as "any time before" (should ask), did not know "at least", and did not know "yesterday"
  (so it would have accepted a deadline in the past). Fixed; 20 of 20 on the second run. Both runs are
  in `docs/EVAL.md`.
- **Community contests.** `/contest JUP Sunday 20:00 WIB prize 0.5 SOL` creates a contest with
  hashed rules; the organizer signs one create+fund transaction in their own wallet on `/k/<id>`;
  Whistle opens entries only after reading the account back from Solana (rules hash, referee, funds).
  Members `/guess` for free; the closest guess wins (ties: earliest entry). Settled with the same rule
  v1 engine and dispute window; no contest or no entries refunds the organizer. Verified end to end on
  a local validator with real CoinGecko data (`scripts/contest-e2e.ts`).
- **x402.** Read the x402 v2 spec (core, HTTP transport, `exact` on SVM) and implemented the server
  side of the Solana scheme: `402` + `PAYMENT-REQUIRED`, a static Path 1 verifier (compute budget
  bounds, one `TransferChecked` to Whistle's token account, fee payer never in any instruction,
  exactly two signers, one memo), Whistle as its own fee-payer sponsor, duplicate-settlement refusal.
  First end-to-end run failed: the verdict took longer than a blockhash lives, so the payment expired.
  Switched to the spec's "upfront" flow (settle, then compute) and added a credit so a payment is never
  lost when the verdict fails afterwards. The next run hit a CoinGecko timeout right after paying; the
  credit covered it. Clean run: 8 of 8 checks on a local validator.
- **Interface pass from the references.** Studied each reference live (Kleros, UMA Explorer, GitHub
  Actions, bonkbot, recent.design; Polymarket refused the connection) and measured what moves and how:
  UMA's `cubic-bezier(0.23,1,0.32,1)` at 180ms became our motion token. Rebuilt the landing page as a
  story: a chat replay in the hero, scrollytelling for the four steps, a dark "where the AI is allowed"
  section, and a rules playground that runs the production engine, so a visitor can make the referee
  call no contest themselves. Proof page got a hover crosshair, an evidence replay and a dispute ring.
  Two bugs found while checking: headline spaces lost around the highlighted word, and counters that
  showed 0 when the observer fired late. Both fixed. Details in `docs/DESIGN.md`.
- **Devnet and a free model.** The first devnet deploy failed: devnet now rejects new SBPF v0-v2
  programs (SIMD-0500), and the program was built as v0 for the LiteSVM tests. Deploy now builds v3.
  Added Groq as a free language-model provider next to Claude (plain fetch, JSON output checked
  against the same Draft schema, explanation still behind the number guard). Groq had retired the
  first model tried; switched to `openai/gpt-oss-120b`. Explanations came back in English when
  Indonesian was asked; the system prompt now names the language rule explicitly.
- **Hosting without a machine on.** Judges should be able to start a challenge themselves at any hour,
  and no laptop should have to stay on for that. Vercel alone can't hold a SQLite file or a polling
  loop, so the storage moved to libSQL (local file in development, Turso when hosted) and every database
  call became async: about 130 call sites, converted with tsc as the checklist and a scan for calls
  left without `await`. Telegram now has a webhook route, and the scheduler pass is one shared function
  that the local loop and a cron route both call. Two catches on the way: the build traced the whole
  project, 48 MB of local databases included, until the database path stopped being resolved at import
  time; and grammY's webhook errors carry the bot token in their context, so the route now logs only
  the message and answers 200 so Telegram doesn't redeliver a failing update. Tests 57/57, eval unchanged.
