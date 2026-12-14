// Interaction captures for the design study (internal): before/after screenshots and animation values.
import { chromium } from "playwright-core";
import { writeFileSync, mkdirSync } from "node:fs";

const browser = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const anims = (page) =>
  page.evaluate(() =>
    document.getAnimations().slice(0, 30).map((a) => {
      const t = a.effect?.getTiming?.() || {};
      return { name: a.animationName || a.transitionProperty, duration: t.duration, delay: t.delay, easing: t.easing };
    }),
  );
const notes = {};

async function run(name, url, vp, fn) {
  const dir = `docs/design/references/${name}`;
  mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: vp, colorScheme: "dark" });
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    notes[name] = await fn(page, dir);
  } catch (e) {
    notes[name] = { error: String(e).slice(0, 200) };
  }
  await ctx.close();
}

// UMA: open a request detail (status steps, challenge period).
await run("uma", "https://explorer.uma.xyz/requests", { width: 1440, height: 900 }, async (page, dir) => {
  await page.screenshot({ path: `${dir}/int-list.jpg`, type: "jpeg", quality: 70 });
  const row = page.locator("table tbody tr").nth(1);
  await row.click({ timeout: 8000 });
  await page.waitForTimeout(120);
  const mid = await anims(page);
  await page.screenshot({ path: `${dir}/int-detail-opening.jpg`, type: "jpeg", quality: 70 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${dir}/int-detail.jpg`, type: "jpeg", quality: 70 });
  const text = (await page.locator("body").innerText()).slice(0, 2500);
  return { animations_on_open: mid, url: page.url(), text };
});

// Linear: nav menu open.
await run("linear", "https://linear.app", { width: 1440, height: 900 }, async (page, dir) => {
  const btn = page.locator("header >> text=Product").first();
  await btn.hover();
  await page.waitForTimeout(80);
  const mid = await anims(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/int-menu.jpg`, type: "jpeg", quality: 70 });
  return { animations_on_open: mid };
});

// Vercel: nav menu open + button press styles.
await run("vercel", "https://vercel.com", { width: 1440, height: 900 }, async (page, dir) => {
  const btn = page.locator("header >> text=Products").first();
  await btn.hover();
  await page.waitForTimeout(80);
  const mid = await anims(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/int-menu.jpg`, type: "jpeg", quality: 70 });
  return { animations_on_open: mid };
});

await browser.close();
for (const [k, v] of Object.entries(notes)) writeFileSync(`docs/design/references/${k}/interactions.json`, JSON.stringify(v, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, { error: v.error, anims: v.animations_on_open?.slice(0, 6), url: v.url }])), null, 1));
