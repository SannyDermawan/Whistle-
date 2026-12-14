// Side-by-side QA image: reference (left) vs our screen (right), same height, labelled.
import sharp from "sharp";
const [refPath, oursPath, out, refLabel, oursLabel] = process.argv.slice(2);
const H = 900;
const load = async (p) => sharp(p).resize({ height: H, fit: "inside" }).png().toBuffer();
const a = await load(refPath), b = await load(oursPath);
const [am, bm] = [await sharp(a).metadata(), await sharp(b).metadata()];
const label = (t, w) => Buffer.from(`<svg width="${w}" height="44"><rect width="100%" height="100%" fill="#111113"/><text x="16" y="28" font-family="Segoe UI, sans-serif" font-size="18" fill="#ededef">${t}</text></svg>`);
const W = am.width + bm.width + 24;
await sharp({ create: { width: W, height: H + 44, channels: 3, background: "#000" } })
  .composite([
    { input: label(refLabel, am.width), left: 0, top: 0 }, { input: a, left: 0, top: 44 },
    { input: label(oursLabel, bm.width), left: am.width + 24, top: 0 }, { input: b, left: am.width + 24, top: 44 },
  ]).png().toFile(out);
console.log("wrote", out);
