// Internal design research: screenshots, computed style tokens, animation values, hover diffs, a hero GIF.
// Usage: node scripts/design/capture.mjs <name> <url> [--follow "<css selector of a link to open first>"]
// Output: docs/design/references/<name>/ (internal, not published). Uses the locally installed Chrome.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;

const [name, url] = process.argv.slice(2);
const fi = process.argv.indexOf("--follow");
const follow = fi > 0 ? process.argv[fi + 1] : null;
const out = `docs/design/references/${name}`;
mkdirSync(out, { recursive: true });

export const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browser = await chromium.launch({ executablePath: CHROME, headless: true });
const report = { url, captured_at: new Date().toISOString(), viewports: {} };

const extract = () => {
  const vis = [...document.querySelectorAll("body *")]
    .filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    })
    .slice(0, 4000);
  const freq = (arr) =>
    Object.entries(arr.reduce((m, v) => ((m[v] = (m[v] || 0) + 1), m), {}))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 14);
  const cs = (e) => getComputedStyle(e);
  const font = (sel) => {
    const e = document.querySelector(sel);
    if (!e) return null;
    const s = cs(e);
    return { sel, text: (e.textContent || "").trim().slice(0, 60), family: s.fontFamily.slice(0, 80), size: s.fontSize, weight: s.fontWeight, lh: s.lineHeight, ls: s.letterSpacing, color: s.color };
  };
  const styles = vis.map(cs);
  const anims = document
    .getAnimations()
    .slice(0, 40)
    .map((a) => {
      const t = a.effect?.getTiming?.() || {};
      const kf = a.effect?.getKeyframes?.() || [];
      return {
        name: a.animationName || a.transitionProperty || a.constructor.name,
        duration: t.duration,
        delay: t.delay,
        easing: t.easing,
        iterations: t.iterations,
        props: [...new Set(kf.flatMap((k) => Object.keys(k).filter((x) => !["offset", "easing", "composite", "computedOffset"].includes(x))))].join(","),
        target: a.effect?.target?.className?.toString?.().slice(0, 40),
      };
    });
  const rootVars = {};
  for (const sh of [...document.styleSheets]) {
    let rules;
    try {
      rules = sh.cssRules;
    } catch {
      continue;
    }
    for (const r of rules || [])
      if (r.selectorText === ":root" || r.selectorText === "html")
        for (const p of r.style || []) if (p.startsWith("--") && Object.keys(rootVars).length < 160) rootVars[p] = r.style.getPropertyValue(p).trim().slice(0, 80);
  }
  return {
    body: { bg: cs(document.body).backgroundColor, htmlBg: cs(document.documentElement).backgroundColor, color: cs(document.body).color, font: cs(document.body).fontFamily.slice(0, 100), size: cs(document.body).fontSize },
    type: ["h1", "h2", "h3", "h4", "p", "nav a", "button", "a", "code", "small", "label"].map(font).filter(Boolean),
    fontSizes: freq(styles.map((s) => s.fontSize + "/" + s.fontWeight)),
    bgColors: freq(styles.map((s) => s.backgroundColor).filter((c) => c !== "rgba(0, 0, 0, 0)")),
    textColors: freq(styles.map((s) => s.color)),
    borderColors: freq(styles.filter((s) => s.borderTopWidth !== "0px").map((s) => s.borderTopWidth + " " + s.borderTopColor)),
    radii: freq(styles.map((s) => s.borderRadius).filter((r) => r !== "0px")),
    shadows: freq(styles.map((s) => s.boxShadow).filter((x) => x !== "none")).slice(0, 8),
    maxWidths: freq(styles.map((s) => s.maxWidth).filter((x) => x !== "none" && x.endsWith("px"))),
    gaps: freq(styles.map((s) => s.gap).filter((x) => x !== "normal" && x !== "0px")),
    paddings: freq(styles.map((s) => s.padding).filter((x) => x !== "0px")).slice(0, 10),
    transitions: freq(styles.map((s) => s.transition).filter((t) => t && !t.startsWith("all 0s") && t !== "none")),
    sticky: vis
      .filter((e) => ["sticky", "fixed"].includes(cs(e).position))
      .slice(0, 8)
      .map((e) => e.tagName + "." + String(e.className).slice(0, 30) + " " + cs(e).position + " backdrop:" + cs(e).backdropFilter),
    animations: anims,
    rootVars,
    docHeight: document.documentElement.scrollHeight,
  };
};

const VIEWPORTS = {
  desktop: { viewport: { width: 1440, height: 900 } },
  mobile: {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  },
};

async function heroGif(page, file) {
  const frames = [];
  for (let i = 0; i < 24; i++) {
    frames.push(await page.screenshot({ type: "png" }));
    await page.waitForTimeout(120);
  }
  const gif = GIFEncoder();
  for (const f of frames) {
    const { data, info } = await sharp(f).resize(720).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pal = quantize(data, 128);
    gif.writeFrame(applyPalette(data, pal), info.width, info.height, { palette: pal, delay: 140 });
  }
  gif.finish();
  writeFileSync(file, gif.bytes());
}

for (const [vp, opts] of Object.entries(VIEWPORTS)) {
  const ctx = await browser.newContext({ ...opts, colorScheme: "dark", locale: "en-US" });
  const page = await ctx.newPage();
  const r = { errors: [] };
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    if (follow) {
      const href = await page.$eval(follow, (a) => a.href).catch(() => null);
      if (href) {
        r.followed = href;
        await page.goto(href, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
      }
    }
    r.finalUrl = page.url();
    if (vp === "desktop") {
      await page.reload({ waitUntil: "domcontentloaded" }).catch(() => {});
      await heroGif(page, `${out}/hero-load.gif`);
    }
    await page.waitForTimeout(1500);
    r.tokens = await page.evaluate(extract);
    const h = r.tokens.docHeight;
    const step = opts.viewport.height * 0.9;
    const max = vp === "desktop" ? 10 : 9;
    for (let i = 0, y = 0; i < max && y < h; i++, y += step) {
      await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: "instant" }), y);
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/${vp}-${String(i).padStart(2, "0")}.jpg`, type: "jpeg", quality: 70 });
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(600);
    if (vp === "desktop") {
      const els = await page.$$("header a, nav a, main a, button");
      r.hovers = [];
      let n = 0;
      for (const el of els) {
        if (n >= 6) break;
        const box = await el.boundingBox().catch(() => null);
        if (!box || box.y > 880 || box.width < 30 || box.height < 16) continue;
        const snap = (e) => {
          const s = getComputedStyle(e);
          return { bg: s.backgroundColor, color: s.color, transform: s.transform, shadow: s.boxShadow, border: s.borderColor, transition: s.transition, text: (e.textContent || "").trim().slice(0, 30) };
        };
        const before = await el.evaluate(snap);
        await el.hover({ timeout: 3000 }).catch(() => {});
        await page.waitForTimeout(450);
        const after = await el.evaluate(snap);
        const pad = 24;
        await page
          .screenshot({ path: `${out}/hover-${n}.jpg`, type: "jpeg", quality: 75, clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(box.width + pad * 2, 1400), height: box.height + pad * 2 } })
          .catch(() => {});
        r.hovers.push({ before, after });
        n++;
      }
      await page.mouse.move(0, 0);
    }
  } catch (e) {
    r.errors.push(String(e).slice(0, 300));
  }
  report.viewports[vp] = r;
  await ctx.close();
}
await browser.close();
writeFileSync(`${out}/capture.json`, JSON.stringify(report, null, 1));
console.log(name, Object.entries(report.viewports).map(([k, v]) => `${k}: ${v.finalUrl ?? "-"} ${v.errors.join(" ")}`).join(" | "));
