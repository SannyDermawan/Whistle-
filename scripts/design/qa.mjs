// Full-page QA screenshots of local screens at desktop 1440x900 and phone 390x844.
// Scrolls through first so scroll reveals have run, and reports overflow and console errors.
import { chromium } from "playwright-core";
const base = process.env.BASE ?? "http://localhost:3000";
const [path, name] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const [tag, vp, mobile] of [["desktop", { width: 1440, height: 900 }, false], ["phone", { width: 390, height: 844 }, true]]) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 200)));
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await page.goto(base + "/" + path.replace(/^\//, ""), { waitUntil: "load" });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `docs/design/qa/${name}-${tag}-fold.png` });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 600) {
    await page.evaluate((v) => window.scrollTo({ top: v, behavior: "instant" }), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: `docs/design/qa/${name}-${tag}.png`, fullPage: true });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  console.log(name, tag, "height", h, "overflow", over, "errors", errors.length ? errors : 0);
  await ctx.close();
}
await browser.close();
