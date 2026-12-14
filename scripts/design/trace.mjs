// Records a CPU-throttled load trace and prints the heaviest main-thread events.
import { chromium } from "playwright-core";
const url = "http://localhost:3100/" + (process.argv[2] ?? "");
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const ctx = await b.newContext({ viewport: { width: 412, height: 823 }, isMobile: true, deviceScaleFactor: 2 });
const p = await ctx.newPage();
if (process.env.CSS) await p.addInitScript((css) => { document.addEventListener("DOMContentLoaded", () => { const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s); }); }, process.env.CSS);
const cdp = await ctx.newCDPSession(p);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
await b.startTracing(p, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "blink", "v8"] });
await p.goto(url, { waitUntil: "load" });
await p.waitForTimeout(4000);
const buf = await b.stopTracing();
const all = JSON.parse(buf.toString()).traceEvents;
for (const n of ["Layout", "UpdateLayoutTree", "Paint", "ParseHTML", "FunctionCall", "EvaluateScript"]) { const xs = all.filter((e) => e.name === n && e.ph === "X"); console.log(n, xs.length, Math.round(xs.reduce((s, e) => s + e.dur, 0) / 1000) + "ms", "max", Math.round(Math.max(0, ...xs.map((e) => e.dur)) / 1000)); }
const ev = all.filter((e) => e.ph === "X" && e.dur > 20000);
const main = ev.filter((e) => e.name === "RunTask").sort((a, b) => b.dur - a.dur).slice(0, 4);
for (const t of main) {
  const kids = ev.filter((e) => e.tid === t.tid && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e !== t).sort((a, b) => b.dur - a.dur).slice(0, 6);
  console.log(`RunTask ${Math.round(t.dur / 1000)}ms:`, kids.map((k) => `${k.name}${k.args?.data?.url ? "(" + k.args.data.url.slice(-30) + ")" : ""}${k.args?.data?.functionName ? "[" + k.args.data.functionName + "]" : ""} ${Math.round(k.dur / 1000)}`).join(" | "));
}
await b.close();
