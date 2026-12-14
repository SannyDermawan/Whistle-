// Checks that links to landing sections land on them. Usage: BASE=http://localhost:3100 node scripts/design/anchors.mjs
import { chromium } from "playwright-core";
const base = process.env.BASE ?? "http://localhost:3000";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const top = (p, id) => p.evaluate((i) => Math.round(document.getElementById(i).getBoundingClientRect().top), id);
for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  const page = async (u) => { const p = await (await b.newContext({ viewport: vp })).newPage(); await p.goto(base + u); await p.waitForTimeout(2000); return p; };
  const out = {};
  for (const id of ["settle", "how", "developers", "recent", "faq"]) out[id] = await top(await page("/#" + id), id);
  const clickFaq = async (p) => {
    if (vp.width > 1000) await p.locator("header a", { hasText: "FAQ" }).first().click();
    else { await p.click('[aria-label="Open menu"]'); await p.locator("[role=dialog] a", { hasText: "FAQ" }).click(); }
    await p.waitForTimeout(2500);
    return top(p, "faq");
  };
  out.clickFromHome = await clickFaq(await page("/"));
  out.clickFromDocs = await clickFaq(await page("/docs"));
  console.log(vp.width, out);
}
await b.close();
