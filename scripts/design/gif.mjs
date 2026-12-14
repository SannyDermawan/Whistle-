// Interaction GIFs of the redesigned screens (dev server on :3000). Output: docs/design/qa/*.gif
import { chromium } from "playwright-core";
import sharp from "sharp";
import gifenc from "gifenc";
const { GIFEncoder, quantize, applyPalette } = gifenc;
const BASE = "http://localhost:3000";

async function record(page, file, { frames, every, clip, width = 720, act }) {
  const shots = [];
  for (let i = 0; i < frames; i++) {
    if (act) await act(i);
    shots.push(await page.screenshot({ clip, animations: "allow", caret: "initial" }));
    await page.waitForTimeout(every);
  }
  const gif = GIFEncoder();
  for (const s of shots) {
    const { data, info } = await sharp(s).resize(width).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pal = quantize(data, 128);
    gif.writeFrame(applyPalette(data, pal), info.width, info.height, { palette: pal, delay: every });
  }
  gif.finish();
  await import("node:fs").then((fs) => fs.writeFileSync(file, gif.bytes()));
  console.log("wrote", file, shots.length, "frames");
}

const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
try {
  // 1. Proof page: VAR review playing through the evidence
  let p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + "/c/mxhiga38f9748937", { waitUntil: "load" });
  const v = p.locator("section.var");
  await v.scrollIntoViewIfNeeded();
  await p.evaluate(() => window.scrollBy(0, -140));
  await p.waitForTimeout(800);
  const box = await v.boundingBox();
  await p.locator(".tbtn.play").click();
  await record(p, "docs/design/qa/proof-var-review.gif", { frames: 34, every: 450, clip: { x: box.x - 8, y: box.y - 8, width: box.width + 16, height: Math.min(box.height + 16, 860) }, width: 760 });

  // 2. Landing hero: chat replay
  p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await p.goto(BASE + "/", { waitUntil: "load" });
  await p.waitForTimeout(300);
  const ph = await p.locator(".phone").boundingBox();
  await record(p, "docs/design/qa/landing-chat-replay.gif", { frames: 40, every: 380, clip: { x: ph.x - 10, y: ph.y - 40, width: ph.width + 20, height: ph.height + 50 }, width: 480 });

  // 3. Rules playground: drag a pool away until no contest
  await p.locator("#rules").scrollIntoViewIfNeeded();
  await p.waitForTimeout(900);
  const pl = await p.locator("div.play").boundingBox();
  const slider = p.locator('.pool-row input[type="range"]').nth(1);
  const sb = await slider.boundingBox();
  await p.mouse.move(sb.x + sb.width * 0.57, sb.y + sb.height / 2);
  await p.mouse.down();
  await record(p, "docs/design/qa/landing-playground.gif", {
    frames: 26, every: 260, clip: { x: pl.x - 8, y: pl.y - 8, width: pl.width + 16, height: pl.height + 16 }, width: 760,
    act: async (i) => { const k = i < 14 ? 0.57 + i * 0.03 : 0.99 - (i - 14) * 0.035; await p.mouse.move(sb.x + sb.width * Math.min(0.99, k), sb.y + sb.height / 2, { steps: 3 }); },
  });
  await p.mouse.up();
} finally {
  await b.close();
}
