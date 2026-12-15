// README screenshots from a deployed site. Usage: BASE=https://... [IP=1.2.3.4] node scripts/design/shots.mjs
import { chromium } from "playwright-core";
const base = process.env.BASE ?? "http://localhost:3000";
const args = process.env.IP ? [`--host-resolver-rules=MAP ${new URL(base).hostname} ${process.env.IP}`] : [];
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args });
const dir = "docs/screenshots";
const open = async (path, viewport) => {
  const p = await (await b.newContext({ viewport, deviceScaleFactor: viewport.width < 500 ? 2 : 1 })).newPage();
  await p.goto(base + path, { waitUntil: "load", timeout: 60000 });
  await p.waitForTimeout(2500);
  return p;
};
let p = await open("/", { width: 1440, height: 1060 });
await p.fill("#hero-claim", "SOL above 250 Friday 20:00 WIB");
await p.keyboard.press("Enter");
await p.waitForTimeout(2500);
await p.screenshot({ path: `${dir}/landing.png` });
p = await open("/c/mxhiga38f9748937", { width: 1440, height: 1000 });
await p.screenshot({ path: `${dir}/proof.png` });
await p.getByText("Review the call").first().evaluate((e) => scrollTo(0, e.getBoundingClientRect().top + scrollY - 150));
await p.waitForTimeout(1500);
await p.screenshot({ path: `${dir}/review.png` });
p = await open("/c/mxhiga38f9748937", { width: 390, height: 844 });
await p.screenshot({ path: `${dir}/proof-mobile.png` });
await b.close();
