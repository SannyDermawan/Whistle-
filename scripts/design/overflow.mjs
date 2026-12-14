// Lists elements wider than a 390px phone. Usage: node scripts/design/overflow.mjs "" docs pricing
import { chromium } from "playwright-core";
const base = process.env.BASE ?? "http://localhost:3000";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
for (const path of process.argv.slice(2)) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  await p.goto(`${base}/${path}`, { waitUntil: "load" });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => {
    const clipped = (e) => { for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== "visible") return true; return false; };
    return { layout: innerWidth, scroll: document.documentElement.scrollWidth, bad: [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > 391 && !clipped(e)).slice(0, 12).map((e) => `${e.tagName} ${Math.round(e.getBoundingClientRect().right)} ${String(e.className).slice(0, 90)}`) };
  });
  console.log("/" + path, "layout", r.layout, "scroll", r.scroll, r.bad);
  await ctx.close();
}
await b.close();
