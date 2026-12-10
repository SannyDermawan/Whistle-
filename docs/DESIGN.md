# Design and motion notes

Whistle copies **interaction patterns** from the references in the brief, never their logos, colours
or artwork. Its own identity is the match sheet: paper, ink, and the referee's yellow and red cards.
Everything below was measured on the live sites (10 Dec 2026) with the in-app browser: computed
transitions, keyframes, sticky elements and frame-by-frame samples while scrolling.

## What each reference does, and what we took

| Reference | Measured | Taken for Whistle |
|---|---|---|
| **kleros.io** (Framer) | Headlines reveal per letter: opacity 0 → 1, scale 2–3 → 1, translateY 20px → 0, blur 10px → 0, staggered, about 1s. Cards rise 150px into place. The hero solid rotates slowly by itself; it does not follow the cursor. Buttons are outline pills that fill softly on hover. An animated loop diagram (organisation → disputes → court → decisions) explains the mechanism. | Headline reveal **per word** (not per letter: our lines are longer), blur 8px → 0, rise 0.35em, 40ms stagger. A mechanism diagram that animates the real loop. |
| **UMA Explorer** (replaces oracle.uma.xyz, which is deprecated) | Lifecycle tabs Requested / Proposed / Disputed / Settled. Rows expand inline in **180ms `cubic-bezier(0.23,1,0.32,1)`**; detail sections enter from `opacity 0, translateY(-4px) scaleY(.985)`; the table reflows from `translateY(4px) scale(.996)`. Hover 150ms. A vertical timeline with ✓ for passed stages, a **countdown ring** (`stroke-dashoffset`) for the challenge period with a live "1h 55m 54s left", and a hollow circle for pending stages. | The easing curve and durations as our motion tokens. Lifecycle tabs on the verdict list. The countdown ring on the dispute window. Timeline states done / now / todo. |
| **Polymarket** market page | Not reachable from this network (connection refused). Pattern from the earlier build: Rules and Resolution source boxes; chart with hover crosshair. | Rules + Resolution source boxes (already on the proof page); **hover crosshair** on the price chart with per-pool values. |
| **GitHub Actions** run page | Run summary (status, total duration), job graph with ✓ and durations, step list where each step expands to its log. Running steps use a rotating ring; keyframes `pulse` (opacity 1 → .3), `circle-progress` (`stroke-dasharray`). | Evidence log as a step list that can be **replayed**: each step ticks from a spinning ring to ✓ in order. Pulse on the live stage. |
| **Stripe receipt** | Docs page had no sample to inspect live; pattern: one big amount, short rows, dashed rules, quiet footer. | Receipt block (already in place) plus a **referee card** that is "shown" when the verdict is final. |
| **bonkbot.io** (Framer + Lenis smooth scroll) | 16,500px page. A **sticky list lights up item by item** as you scroll (grey → ink). Big stat numbers. "How it works" is **scrollytelling**: a 3,072px section (4 × 768) keeps a phone sticky while steps 01–04 scroll past; four stacked videos swap per step; a vertical rule joins the step numbers. Background shifts light → dark between chapters. | The scrollytelling pattern for "How it works": sticky Telegram phone that changes state per step, steps light up, a progress rule fills as you scroll. Stat numbers that count up once. No smooth-scroll hijacking (it fights trackpads and screen readers). |
| **godly.website** (now recent.design) | Masonry of cards; previews play only while visible (9 of 19 videos playing). | Motion runs only in view (IntersectionObserver) and stops off-screen. |

## Motion tokens

```
--ease-out:   cubic-bezier(0.23, 1, 0.32, 1)   UMA row expand; all entrances
--ease-inout: cubic-bezier(0.65, 0, 0.35, 1)   things that move between two states
--t-fast:  150ms   hover, press
--t-ui:    180ms   expand/collapse, tabs
--t-enter: 700ms   section and headline entrances
stagger:   40ms per word, 70ms per list item
```

Rules we hold ourselves to:

- Motion explains state (locked, counting down, settled), it is not decoration. Nothing loops
  forever except the live-stage pulse and the demo chat, and both stop when off screen.
- `prefers-reduced-motion: reduce` turns every entrance into a plain fade-free render and stops loops.
- Every interactive demo uses the real code: the rules playground runs the production `pricePoint`.
- No custom cursor (none of the references uses one), no parallax, no scroll hijacking.

## What was built from this

| Where | Component | Reference pattern |
|---|---|---|
| Landing hero | `SplitWords`: headline words rise from a 8px blur, 40ms apart | Kleros letter reveal, toned down to words |
| Landing hero | `ChatReplay`: scripted Telegram group (ask → clarify → rules → lock → settle) with typing dots, button taps and a stage bar; plays only while visible, loops | bonkbot phone, godly "play in view" |
| Stats band | `CountUp` on the real numbers from `eval/results.json` (28/30, 20/20, 5/5) | bonkbot big stats |
| How it works | `HowItWorks`: sticky stage + steps that light up; rail fills with scroll; per step a live panel (highlighted fixes, hash scramble → lock, chart line draw + median pop, receipt with referee card and dispute ring). Below 900px each panel sits inline under its step | bonkbot scrollytelling, UMA ring |
| AI boundary | Dark section, five nodes (AI / Code / Code / AI / Guard) with a signal travelling along the edges | Kleros loop diagram |
| Rules | `RulesPlayground`: three pools with sliders, "goes quiet" and "wild trade" toggles; the verdict is computed by the production `pricePoint` (rule v1) | Polymarket rules box, made interactive |
| Recent verdicts | `VerdictTabs`: All / Live / Settled / No contest with a sliding indicator, rows re-enter at 35ms stagger | UMA lifecycle tabs |
| Proof page | Price chart: lines draw in, median dot pops, hover crosshair reads each pool's close at that minute | Polymarket crosshair |
| Proof page | Evidence log "Replay run": steps tick queued → spinning → done in recorded order | GitHub Actions run |
| Proof page | Live stage pulse; dispute window as a draining ring with the time left; a referee card on a final receipt | GitHub pulse, UMA ring, Stripe receipt |
| Status | Counters count up once | bonkbot stats |

Fail-safes: entrance keyframes use `both` fill with a visible base state, so text is never left
hidden if animations are paused; `CountUp` drops to 0 only when counting starts and lands on the true
value by timer if frames are throttled. Verified at 1280px and 375px (no horizontal overflow).
