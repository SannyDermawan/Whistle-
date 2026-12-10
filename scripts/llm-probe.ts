/** Smoke test for the configured LLM provider: one parse and one guarded explanation. */
import { loadEnv } from "../src/env";
loadEnv();
import { llmParse, llmExplain, llmProvider, llmModel } from "../src/agent/llm";

console.log("provider", llmProvider(), llmModel());
const d = await llmParse("bonk tembus 0,00003 jumat malam jam 8 wib", Date.parse("2026-12-10T08:00:00Z"), "Asia/Jakarta", null);
console.log("parse", JSON.stringify(d));
const facts = { token: "BONK", threshold: "0.00003", price_at_deadline: "0.00002871", pools: 3, spread_pct: "0.42", outcome: "claim failed" };
const e = await llmExplain(facts, "id", "probe");
console.log("explain", JSON.stringify(e));
