// Page height and count of key landmarks at phone width (checks for duplicated content).
import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
await p.goto("http://localhost:3000/" + (process.argv[2] ?? ""), { waitUntil: "networkidle" });
console.log(await p.evaluate(() => ({ h: document.documentElement.scrollHeight, h1: document.querySelectorAll("h1").length, hero: document.querySelectorAll(".hero").length })));
await b.close();
