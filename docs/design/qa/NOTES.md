# Visual QA: proof page and landing (round 1)

Internal. Side-by-side images: `proof.png` (vs UMA Explorer request detail), `landing.png` (vs Linear hero).
Full-page captures: `*-desktop.png` (1440x900) and `*-phone.png` (390x844, DPR 2). GIFs: `proof-var-review.gif`,
`landing-chat-replay.gif`, `landing-playground.gif`. Scripts: `scripts/design/{qa,gif,sbs,overflow,trace,lh}.mjs|sh`.

## Proof page `/c/{id}` vs UMA request detail

| Difference found | Fix |
|---|---|
| Phone page was 417px wide (pool table widened `.stack` grid) | `.stack` uses `minmax(0, 1fr)`; scrollWidth now 390 |
| Chart unreadable on phone (720 viewBox scaled to 5px labels) | chart measures its container, fixed 260px height, no layout shift |
| Three pools all named "SOL / USDC" in the legend | legend adds the DEX (orca, meteora, raydium-clmm) |
| "window" label collided with the deadline label | moved to the top of the window band |
| VAR monitor opened on "Final" (little detail) | opens on the step that computed the deadline price |
| `at` shown as unix seconds in VAR | shown as UTC time |
| Rejected state showed two red nodes in a row | only the step that failed is red |
| UMA shows relative time ("+3m ago") in the timeline | kept absolute UTC on purpose: a proof must read the same tomorrow |
| UMA puts market rules on the left | rules stay in the right rail next to the timeline; the result leads because it is what people come for |

## Landing vs Linear / Vercel

| Difference found | Fix |
|---|---|
| Sections sat 15px left of the hero (`.section` padding reset `.wrap` padding) | `padding-block` only |
| Stat numbers rendered at 22px (`.sv span` hit the CountUp span) | selector excludes `.tnum` |
| Hero chip dot had no colour | `.chip .dot` filled |
| Old `.stats` / `.play` classes clashed with proof classes | landing.css rewritten; playground scoped to `div.play` |

## Performance (Lighthouse mobile, production build on this laptop)

Accessibility 100 on both screens, CLS 0, LCP 2.5–3.0 s. Performance swung between 63 and 96 run to run;
`benchmarkIndex` moved from 1066 to 3232 between runs while other processes used the CPU, so the local
number is not trustworthy. Changes made because the trace showed them anyway:

- removed `filter: blur()` from the per-word headline animation (expensive raster at 64px)
- live dots, pulse and timeline "now" ring animate `transform`/`opacity` on a pseudo-element instead of `box-shadow`
- chart lines fade in (opacity) instead of drawing with `stroke-dashoffset` (not composited)
- removed `backdrop-filter` on the sticky nav and scorebug (near-opaque backgrounds instead)
- removed global `text-wrap: pretty` on paragraphs

To confirm the ≥90 target, run PageSpeed Insights on the deployed URL.

Note: the Next dev overlay "1 issue" during captures is a hydration warning on `caret-color` of the range inputs,
injected by Playwright's screenshot caret hiding, not by the app.

## v2 (11 Dec 2026): reference-driven rebuild

After user review ("AI slop, not interactive enough"), rebuilt on the system of botguide / agenteco / bountwin
(captures and measured tokens in `docs/design/references/`). See DESIGN.md "v2".

Checks on the final code:
- vitest 57/57; eval unchanged (30 historical: 28 agree / 2 disagree, 93.3%; ambiguous 20/20; manipulation 5/5; number guard pass)
- `next build` ok; tsc clean; no horizontal overflow at 390px (landing, proof)
- Lighthouse mobile (local, :3100): Accessibility 100 on landing and proof, CLS 0, Best practices 96.
  Fixed on the way: aria-label on a span (checks), unnamed story step buttons on phone, CLS 0.048 from the
  claim box answer appearing after mount, parser + zod moved out of the initial bundle (dynamic import).
- Performance is NOT verified: runs swung 43-69 with benchmarkIndex 300-2463 while a qemu VM (not ours)
  kept the CPU at 40-50%. A throttled trace of the proof page shows ~0.5 s layout total, not the 10 s
  Lighthouse reported under load. Needs PageSpeed on the deployed URL.
- U+202F in LLM explanations rendered as no space in Geist; replaced with U+00A0 on display only.

## v3 (14 Dec 2026): BOTGuide-style rebuild

Screens: `v3-*.png`. Tools: `scripts/design/{qa,overflow,anchors}.mjs`, `scripts/design/lh.sh`.

- vitest 57/57, tsc clean, `next build` ok. Eval unchanged: 28/30 historical, 20/20 ambiguous, 5/5 manipulation, number guard pass.
- No horizontal overflow at 390px. The landing was 526px wide on phones (grid column in "Recent calls" pushed the menu button off screen); `qa.mjs` missed it, `overflow.mjs` catches it.
- Lighthouse mobile, local production build: landing 94-100 over the last six runs, other pages 100. Accessibility 100; the landing sometimes reports 97 when a demo line is sampled mid-fade. CLS 0-0.001.
  Before the fix the landing scored 59-93: per-frame repaints in the hero (background-position, box-shadow, blur) kept the raster thread busy.
- Reduced motion: bento "Settle" was blank and "Rules" showed two texts on top of each other; both fixed.
- Not checked: real phones, Safari, Firefox, screen readers.
