// Dev probe: token lookup + pool selection against the live API. Usage: npx tsx scripts/probe.ts BONK
import { CoinGecko, sqlCache } from "../src/core/coingecko";
import { findTokenCandidates, pickToken, selectPools } from "../src/core/market";
import { getRules } from "../src/core/rules";
import { get, run } from "../src/db";
const cg = new CoinGecko({ cache: sqlCache({ get, run }) });
for (const sym of process.argv.slice(2)) {
  const { candidates } = await findTokenCandidates(cg, sym);
  console.log(sym, cg.label, candidates.slice(0, 5).map((c) => `${c.name}:${c.mint.slice(0, 6)}:${Math.round(c.liquidity_usd)}:${c.listed}`));
  const pick = pickToken(candidates);
  console.log(" pick:", pick.kind, pick.kind === "picked" ? pick.token.mint : "");
  if (pick.kind === "picked") {
    const sel = await selectPools(cg, pick.token.mint, getRules("v1"));
    console.log(" ref", sel.reference_price);
    for (const c of sel.considered.slice(0, 8)) console.log("  ", c.chosen ? "*" : " ", c.name, c.dex, Math.round(c.liquidity_usd), Math.round(c.volume_24h_usd), c.token_price_usd, c.excluded_reason ?? "");
  }
}
