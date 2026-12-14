// Contact sheet: desktop shots (2 columns) + mobile shots (row) for one reference folder.
// Usage: node scripts/design/sheet.mjs <folder> [maxDesktop=4] [maxMobile=4]
import sharp from "sharp";
import { readdirSync } from "node:fs";

const [dir, md = "4", mm = "4"] = process.argv.slice(2);
const files = readdirSync(dir);
const desk = files.filter((f) => /^desktop-\d+\.jpg$/.test(f)).slice(0, +md);
const mob = files.filter((f) => /^mobile-\d+\.jpg$/.test(f)).slice(0, +mm);
const DW = 720, DH = 450, MW = 260, MH = 563, G = 8;
const rows = Math.ceil(desk.length / 2);
const W = Math.max(DW * 2 + G, mob.length * (MW + G));
const H = rows * (DH + G) + (mob.length ? MH : 0);
const comp = [];
for (const [i, f] of desk.entries())
  comp.push({ input: await sharp(`${dir}/${f}`).resize(DW, DH).toBuffer(), left: (i % 2) * (DW + G), top: Math.floor(i / 2) * (DH + G) });
for (const [i, f] of mob.entries()) comp.push({ input: await sharp(`${dir}/${f}`).resize(MW, MH).toBuffer(), left: i * (MW + G), top: rows * (DH + G) });
await sharp({ create: { width: W, height: Math.max(H, 1), channels: 3, background: "#222" } }).composite(comp).jpeg({ quality: 72 }).toFile(`${dir}/sheet.jpg`);
console.log(`${dir}/sheet.jpg`);
