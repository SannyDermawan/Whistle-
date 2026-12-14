// Writes docs/design/references/<name>/notes.md from capture.json plus the observations below (internal).
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const OBS = {
  linear: `Take: near-black canvas (#08090A) with surfaces as white at 2-8% alpha, 1px borders at rgba(255,255,255,.08);
tight display type (44/590, -0.44px) over 15px body; product UI shown as the hero instead of illustration;
section headers as a bold sentence + a muted continuation ("Build on a shared foundation. Structured context...");
hover = text from #8A8F98 to #F7F8F8 plus a 8% white wash, 100 ms cubic-bezier(.25,.46,.45,.94);
mobile keeps the same hierarchy, product shots cropped not shrunk. Nav menu opens on hover with 100 ms colour transitions.`,
  raycast: `Take: #07080A canvas, cards white 5% with 1px white 10% border, 11-12px radii; Geist-like mono for small labels;
reveal = fade-in-up 1000 ms with staggered delays; hover transitions use cubic-bezier(.23,1,.32,1) for opacity 400 ms and
transform/shadow 200 ms. One loud brand visual in the hero only; the rest is quiet. Bento grid of small feature tiles.`,
  vercel: `Take: pure #000 background, text #EDEDED / secondary #A1A1A1, 6px radii, pill buttons; huge display type
(64/400 with -3.84px tracking) and very sparse sections; customer stat as bold + muted sentence; all hovers 100-150 ms
cubic-bezier(.4,0,.2,1), colour only, no movement. Sticky header without blur. Glow reserved for one hero object.`,
  polymarket: `Only the mobile market page loaded once (connection refused from this network afterwards; desktop not captured).
Take: market header with icon + title + date; "Price to beat" vs "Final price" big numbers side by side with the delta in red/green;
a chart with a dashed target line labelled "Target"; a facts list (Volume, End date, Market opened) with leading icons;
separate boxes for Resolution source (link) and Resolver; tabs for Comments / Holders / Activity below.`,
  uma: `oracle.uma.xyz is retired; captured explorer.uma.xyz. Light theme, so only structure is taken, not colours.
Take: list with a per-row challenge-period progress bar + "1h 56m left" in green; row expands in place (180 ms) into
two columns: Market rules (left, long text, possible outcomes as chips) and a right rail with Proposed value, Bond/Reward,
an explicit acknowledgement checkbox before "Dispute", and a vertical Timeline: Requested (done) -> Proposed (done, +3m ago)
-> Challenge period (clock icon, time left) -> Settled (pending, hollow). Pulse 2 s on live items.`,
  kleros: `Framer marketing site, purple brand (not used). Take only: big numbered steps for the dispute process and
generous 64px section gaps; hover on nav = translucent wash. Nothing in its palette fits our rules.`,
  hyperliquid: `Take: dense dark data layout (#0D171C canvas, 12px text, 1px #313B40 borders, 8px radii), tabs with an
underline, numbers right-aligned in tabular figures, price up/down in teal/red, hover changes background only (200 ms ease-in-out).
Mobile collapses to tabs (Chart / Order book / Trades) instead of stacking every panel.`,
};

for (const [name, obs] of Object.entries(OBS)) {
  const f = `docs/design/references/${name}/capture.json`;
  let measured = "";
  if (existsSync(f)) {
    const r = JSON.parse(readFileSync(f, "utf8"));
    for (const [vp, v] of Object.entries(r.viewports)) {
      const t = v.tokens;
      if (!t) {
        measured += `\n### ${vp}\nNot captured: ${(v.errors || []).join(" ").slice(0, 160)}\n`;
        continue;
      }
      const top = (a, n = 6) => a.slice(0, n).map(([k, c]) => `\`${k}\` (${c})`).join(", ");
      measured += `\n### ${vp} (${v.finalUrl})
- Body: bg \`${t.body.bg}\`, text \`${t.body.color}\`, font ${t.body.font.split(",")[0]} ${t.body.size}
- Type: ${t.type.filter((x) => ["h1", "h2", "h3", "p", "button"].includes(x.sel)).map((x) => `${x.sel} ${x.size}/${x.weight} lh ${x.lh} ls ${x.ls}`).join("; ")}
- Font sizes in use: ${top(t.fontSizes)}
- Surfaces: ${top(t.bgColors)}
- Text colours: ${top(t.textColors)}
- Borders: ${top(t.borderColors, 4)}
- Radii: ${top(t.radii)}
- Max widths: ${top(t.maxWidths, 4)}; gaps: ${top(t.gaps, 5)}
- Transitions: ${t.transitions.slice(0, 4).map(([k]) => "`" + k.slice(0, 120) + "`").join("; ")}
- Animations: ${t.animations.slice(0, 5).map((a) => `${a.name} ${a.duration}ms delay ${a.delay} ${a.easing} [${a.props}]`).join("; ") || "none running"}
- Sticky/fixed: ${t.sticky.slice(0, 3).join("; ") || "none"}
`;
      if (v.hovers?.length) measured += `- Hover: ${v.hovers.slice(0, 4).map((h) => `"${h.before.text}" bg ${h.before.bg}->${h.after.bg}, colour ${h.before.color}->${h.after.color}`).join("; ")}\n`;
    }
  }
  writeFileSync(
    `docs/design/references/${name}/notes.md`,
    `# ${name}\n\nInternal design research for Whistle. Screenshots and values are for study only, never shipped.\n\n## What we take\n\n${obs}\n\n## Measured\n${measured}`,
  );
}
console.log("notes written");
