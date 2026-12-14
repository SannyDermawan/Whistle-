# Whistle design system

> **v3 is current (14 Dec 2026).** At the user's request the site now follows BOTGuide (the user's own project):
> same palette, navbar with preview mega-menus, hero with an input that does something, bento, scrollytelling,
> tabbed code window, footer. Anything below that disagrees with this box is history.
>
> - **Tokens** live in `app/globals.css` (Tailwind v4 `@theme`): bg `#0a0a0a`, card `#161616`, line `#1f1f1f`, muted `#8a8a8a`, accent `#2fdba6`.
>   Old page CSS is imported into the `legacy` cascade layer, so utilities always win. An `!important` inside that layer beats everything outside it: avoid them.
> - **Components** are in `app/_components/bg/`. The hero box runs the bot's real rule parser in the browser.
> - **Honesty**: illustrative panels carry an "Example" tag; slots, settled counts, recent calls, the Settle panel and eval numbers are real.
> - **Motion**: loops animate `transform`/`opacity` only. The one exception, the headline shine, starts after 6 s. With reduced motion, bento loops hold their 90% frame.
> - **Below the fold** is laid out on first interaction (`BelowFold.tsx`); `scripts/design/anchors.mjs` checks that section links still land.

> **v2 (11 Dec 2026), after user review.** The first build read as generic ("AI slop", not interactive enough).
> The user pointed at three of their own shipped sites as the bar: botguide-ruddy.vercel.app, agenteco.web.id,
> bountwin.vercel.app (captures in `docs/design/references/{botguide,agenteco,bountwin}`). v2 takes their system;
> where this file below still says otherwise, v2 wins.
>
> **What changes**
> - Type: **Geist / Geist Mono** (all three references). Display 64-88px, weight 600-650, tracking -0.03em.
> - Colour: canvas `#07080A`; cards `#0C0D10` / `#121316` / `#1C1D21`; text `#F3F5F7` / `#A3ABB6` / `#808996`;
>   **one accent: floodlight mint `#83E9BC`** (Bountwin green, which for a referee reads as the pitch), also
>   used for win/confirmed. Yellow `#F5C518` = waiting/dispute window, red `#FF6B5E` = no contest. All pass AA
>   (lowest: `#808996` on `#1C1D21` = 4.8:1).
> - Light: the hero and the closing CTA get **floodlight beams** over faint pitch markings (slow, transform-only).
>   The final verdict keeps its glow. Nothing else glows.
> - Surfaces: cards have the references' inset highlight (`inset 0 0 0 1px rgba(255,255,255,.075)`,
>   `inset 0 1px 0 rgba(255,255,255,.07)`) and a deep drop (`0 30px 60px -30px rgba(0,0,0,.85)`). Radii 8/12/16/24, pills.
> - Motion: expo ease `cubic-bezier(.16,1,.3,1)` for reveals, `cubic-bezier(.4,0,.2,1)` 150-200ms for UI.
> - Navigation: **floating pill nav** with an icon per section and a scroll-spy active pill (all three).
> - **Professional footer** (Bountwin): brand + licence line, "Built on" networks, program ID and token with copy
>   buttons, link columns (Product, Developers, Network, Project), and a status line ("Devnet only · free points").
>
> **What becomes interactive** (each pattern from a reference, each fed by real code or real data)
> 1. **Hero claim box** (BOTGuide "Ask" input): type any sentence, the *production* rule parser
>    (`ruleParse` + `evaluateWithDeadline`) runs in the browser and shows the draft Rules card and the question
>    Whistle would ask. Token lookup against CoinGecko happens only in the bot, and the card says so.
> 2. **Scroll story** (Bountwin "six steps", AgentEco step bar): sticky step tabs (Ask, Clarify, Lock, Settle,
>    VAR) and a sticky Telegram frame that changes with the step; each step lists "In the chat" and "On-chain".
> 3. **Live from devnet bento** (BOTGuide bento): latest verdict, program and transactions, CoinGecko calls in
>    the last 24 h, eval results, all from the database or `eval/results.json`.
> 4. **Checks tabs** (Bountwin "Five checks"): Clean call / Pools disagree / VAR dispute, each a checklist of
>    what the engine verifies, with the clean call fed by the real latest verdict.
> 5. **Rules playground**, **developer code tabs** with copy (curl, MCP, x402), **FAQ accordion**, **closing CTA**.
>

Whistle is a referee. The web is the **match broadcast**: a live scorebug while a challenge runs, a whistle at
the deadline, "Full time" when the verdict is final, and a **VAR review** that replays every step of the
resolution from the evidence log. The look is a dark broadcast control room: black canvas, quiet grey
surfaces, one bright signal colour, and the referee's cards for state.

Research behind this lives in `docs/design/references/<site>/` (screenshots, measured values, notes; internal).
What was measured and taken from each reference is listed at the end.

## Principles

1. **Evidence first.** Every number on a proof page comes from the stored verdict or evidence log. Example data
   on the landing page carries an `Example` label.
2. **One loud moment.** Glow and gradient are reserved for the final whistle (Full time / No contest). Everything
   else is flat surfaces and 1px borders, the way Linear and Vercel keep their pages quiet around one hero object.
3. **State is a card.** Yellow card = waiting (open, dispute window). Red card = no contest, rejected, expired.
   Green is a confirmation light, not a card: claim held, transaction confirmed. Live = pulsing signal dot.
4. **Dense where it is data, airy where it is story.** Proof page and tables follow Hyperliquid/UMA density
   (12-14px, tabular figures, right-aligned numbers). Landing sections follow Vercel/Linear spacing (96px+).
5. **Mobile is a first-class viewport.** Proof links are opened from Telegram on phones: one column, the
   scorebug stays on top, the VAR player is a bottom-anchored control bar.

## Tokens

All tokens are CSS custom properties in `app/globals.css`.

### Colour

| Token | Value | Use | Contrast on `--bg` |
|---|---|---|---|
| `--bg` | `#000000` | page canvas | |
| `--s1` | `#0A0A0B` | cards, sections | |
| `--s2` | `#111113` | raised: card headers, inputs, code | |
| `--s3` | `#18181B` | hover, selected rows, chips | |
| `--line` | `rgba(255,255,255,.08)` | default 1px borders | |
| `--line-2` | `rgba(255,255,255,.14)` | strong borders, focus-less outlines | |
| `--fg` | `#EDEDEF` | primary text | 18.0:1 |
| `--fg-2` | `#A1A1AA` | secondary text | 8.2:1 |
| `--fg-3` | `#8B8B94` | tertiary text, labels (min 12px) | 6.2:1 (5.2:1 on `--s3`) |
| `--accent` | `#7C8CFF` | Whistle signal: links, focus, primary actions, live chart line | 7.1:1 |
| `--accent-ink` | `#0B0D1F` | text on accent fills | 6.5:1 on accent |
| `--win` | `#3DD68C` | claim held, confirmed, valid pool | 11.2:1 |
| `--wait` | `#F5C518` | yellow card: open, dispute window, pending tx | 12.9:1 |
| `--red` | `#FF5A4E` | red card: no contest, rejected, excluded pool, spike | 6.8:1 |

Tinted fills for chips use the same hue at 12% alpha with a 28% alpha border. No cream, beige or off-white
anywhere. Light mode is not offered.

### Typography

Fonts are open-licensed Google fonts via `next/font` (no brand fonts): **Inter Tight** for UI and display,
**JetBrains Mono** for numbers, hashes, clocks and code.

| Role | Size / weight / line-height / tracking |
|---|---|
| Display XL (landing hero) | 64px / 600 / 1.02 / -0.035em (40px on mobile) |
| Display (section) | 40px / 600 / 1.1 / -0.03em (28px on mobile) |
| H1 (proof claim) | 30px / 600 / 1.15 / -0.02em (22px on mobile) |
| H3 (card title) | 14px / 600 / 1.3 / 0 |
| Body | 15px / 400 / 1.55 |
| Small | 13px / 400 / 1.5 |
| Label | 12px mono / 500 / uppercase off; `--fg-3` |
| Scoreboard number | mono 28-44px / 500 / tabular-nums |

Section headers use the Linear pattern: a bold sentence followed by a muted continuation in the same line.

### Space, radius, elevation

- Spacing scale (4px base): 4, 8, 12, 16, 20, 24, 32, 48, 64, 96, 128.
- Content width: 1200px (landing), 1120px (proof page), gutters 24px (16px mobile).
- Radius: 6px controls and chips, 10px cards, 14px hero panels, 999px pills.
- Borders, not shadows. One shadow token for floating UI (menus, VAR control bar):
  `0 8px 32px rgba(0,0,0,.6), 0 0 0 1px var(--line-2)`.
- Glow (final whistle only): `0 0 0 1px color-mix(in srgb, var(--win) 40%, transparent), 0 0 48px -8px var(--win)`
  (red for no contest).

### Icons

Inline SVG, 16px on a 1.5px stroke, `currentColor`. Referee card = 10x14 rounded rectangle, slightly rotated.
No icon fonts, no emoji.

## Motion

| Token | Value | Source |
|---|---|---|
| `--ease-out` | `cubic-bezier(.23,1,.32,1)` | Raycast hover/reveal, UMA |
| `--ease-std` | `cubic-bezier(.25,.46,.45,.94)` | Linear hover |
| `--t-hover` | 120ms | Linear 100ms, Vercel 100-150ms |
| `--t-ui` | 200ms | tabs, toggles, row expand (UMA 180ms) |
| `--t-reveal` | 640ms | section reveal (Raycast 1000ms, shortened) |

- **Hover**: colour and background only (Vercel/Linear never move on hover). Text `--fg-2` to `--fg`,
  background to `--s3`. Buttons: background lightens; no translate.
- **Press**: `scale(.98)` for 80ms on buttons.
- **Reveal on scroll**: opacity 0 to 1 and 12px rise, `--t-reveal`, `--ease-out`, 60ms stagger between siblings,
  once. Content is visible without JS (animations use `both` fill from a visible base).
- **Status transitions**: timeline nodes fill in 200ms; the active node has a 2s pulse ring (UMA uses a 2s pulse).
- **Countdowns**: digits are tabular and tick once per second without animation; the dispute bar drains linearly.
- **Final whistle**: the result card fades in with the glow, 640ms, once.
- **VAR review**: one step every 1100ms; the active step slides its detail panel in 200ms; the chart highlights
  the matching region; progress bar fills linearly.
- **Performance rule**: animate only `transform` and `opacity`. Pulse rings are a scaled pseudo-element, never an
  animated `box-shadow`; no `filter: blur()` animation on large text; no `backdrop-filter` on sticky bars; chart lines
  fade in rather than draw with `stroke-dashoffset`. (Found in the round-1 trace, see `docs/design/qa/NOTES.md`.)
- **Reduced motion** (`prefers-reduced-motion: reduce`): no transforms, no reveal, no pulse, no autoplay in VAR
  (manual stepping only), chart drawn instantly. Colour changes stay.

## Components

| Component | Description | States |
|---|---|---|
| Scorebug | Sticky top bar on the proof page: status pill (LIVE / FT / VAR / NO CONTEST), token pair, clock (countdown to deadline or dispute end), points | open, live, deciding, dispute window, final, no contest, cancelled |
| Status pill / referee card | Pill with a card glyph or live dot | live, yellow, red, green, neutral |
| Rules card | Explicit claim, sides, deadline (local + UTC), token mint, tie rule, rules hash; then Resolution source with endpoint and pool table | pending lock, locked |
| Result card ("Full time") | Outcome headline, explanation, key numbers (price at deadline vs threshold, spread, valid pools), hashes | pending, decided (yellow: dispute window), final, no contest, disputed |
| Timeline | Vertical stepper (UMA): Drafted, Open, Locked, Deadline, Verdict, Dispute window, Final. Each with time, a tx link when on chain | done, now (pulse), todo (hollow), bad (red) |
| Dispute countdown | Bar that drains over the dispute window + "12m 30s left" | running, closed |
| Window chart | Last hour per pool, shaded settle window, threshold line (dashed, labelled), final median dot; hover crosshair | data, empty |
| Pool readings | Table, one row per pool, closes as mono chips, median right-aligned, excluded rows in red | valid, excluded, spike |
| Evidence row | Kind glyph, title, endpoint, status, sha256 short, cached flag | fetch, compute, decision, chain, note |
| VAR review player | Monitor (current step detail) + step rail + transport (play/pause, prev/next, restart), keyboard: Space, Left, Right | idle, playing, paused, done |
| League table | Rank, player, points, W/L/NC, streak (later screen) | |
| API code block | Mono, `--s2` surface, copy button (later screen) | |

## Screens

### Proof page `/c/{id}` (references: Polymarket market page, UMA explorer detail, Hyperliquid density)

1. **Scorebug** (sticky): status pill, `TOKEN` + claim short form, clock, points, link to share.
2. **Header**: claim as H1, group name and rule version as labels.
3. **Two columns** (1fr 360px; one column under 960px):
   - Left: Result card, Window chart, Pool readings, VAR review player with evidence log.
   - Right rail (sticky on desktop): Timeline with dispute countdown, Rules card, Resolution source,
     On Solana (accounts + 3 transactions), CoinGecko attribution.
4. States: drafting (no terms), open (waiting for the other side), locked (countdown to deadline), resolving,
   decided (dispute window running, yellow), disputed (VAR in progress), final (Full time, green glow),
   no contest (red card, red glow), cancelled/expired/rejected (red card, reason shown), not found (404).
   Loading: the page is server-rendered, so there is no client loading state; the chart and VAR player reserve
   their height so nothing shifts.

### Landing `/` (references: Linear, Vercel, Raycast)

1. Hero: headline + subline, two actions (Add to Telegram, See a real proof page), and the **live chat demo**
   (animated Telegram thread: claim, clarifying question, rules card, verdict) labelled `Example`.
2. Proof strip: real numbers from the latest eval run.
3. **Lock, Settle, Dispute**: three steps, each with a small live visual (hash locking, median from pools,
   VAR second path).
4. **Live proof page preview**: a real recent challenge (from the database) rendered as a compact scorebug +
   result card + mini timeline; falls back to a labelled example if the database is empty.
5. Rules playground (existing engine on synthetic candles, labelled `Example`).
6. For communities (funded contests) and For developers (Resolution API, x402, MCP) side by side, with a code block.
7. Business model: free for players, paid by people who run things.
8. Footer with CoinGecko / GeckoTerminal attribution.
   States: recent verdicts empty -> example card with label.

### Later screens (after approval)

Group league table `/g/{id}`, contest `/k/{id}`, API docs `/docs`, pricing, status. They inherit the tokens now
and get their own pass after the two key screens are approved.

## Telegram cards

Rules card and verdict card images rendered from the same tokens (dark surface, one status colour, mono
numbers), attached to the bot's existing messages. Text and buttons stay short. (Planned after approval.)

## What each reference contributed

| Reference | Measured | Taken |
|---|---|---|
| linear.app | bg `#08090A`, surfaces white 5-8%, border white 8%, h1 44/590 -0.44px, hover 100ms `cubic-bezier(.25,.46,.45,.94)` | surface ladder, hover easing, bold+muted section headers |
| raycast.com | bg `#07080A`, cards white 5% + 10% border, radius 11-12px, reveal fade-in-up 1000ms, `cubic-bezier(.23,1,.32,1)` | ease-out curve, reveal, one loud hero visual |
| vercel.com | bg `#000`, text `#EDEDED`/`#A1A1A1`, radius 6px, h1 64/400 -3.84px, transitions 100-150ms colour only | pure black canvas, colour-only hover, sparse sections |
| polymarket.com | mobile only (refused from this network) | Price to beat vs Final price, dashed target line, Resolution source box |
| explorer.uma.xyz | row expand 180ms, 2s pulse, challenge-period bar with time left | rules left / timeline right, dispute acknowledgement, vertical timeline |
| app.hyperliquid.xyz | 12px data text, `#313B40` borders, 8px radii, 200ms ease-in-out | density, tabular figures, mobile tabs |
| kleros.io | 64px section gaps | numbered dispute steps |
