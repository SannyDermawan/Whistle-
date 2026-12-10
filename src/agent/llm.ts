/**
 * The LLM does two narrow jobs:
 *  1. turn a loose sentence into a Draft (structured output), when the rule parser can't;
 *  2. write a short explanation from numbers the engine already computed.
 * It never decides outcomes. Explanations go through the number guard; on failure the
 * deterministic narration is used instead. Spend is recorded and capped.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { DraftSchema, type Draft } from "./draft";
import { guardExplanation } from "../core/explain";
import { get, run, nowIso, logFailure } from "../db";

const PRICES: Record<string, { in: number; out: number }> = {
  "claude-sonnet-5-5": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
  "claude-opus-5-5": { in: 4, out: 20 },
};

/** "groq" (free tier, rate-limited) when GROQ_API_KEY is set and no Anthropic key, unless LLM_PROVIDER says otherwise. */
export function llmProvider(): "anthropic" | "groq" | null {
  const want = process.env.LLM_PROVIDER;
  if (want === "groq") return process.env.GROQ_API_KEY ? "groq" : null;
  if (want === "anthropic") return process.env.ANTHROPIC_API_KEY ? "anthropic" : null;
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.GROQ_API_KEY) return "groq";
  return null;
}

export function llmModel(): string {
  if (llmProvider() === "groq") return process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  return process.env.LLM_MODEL || "claude-sonnet-5-5";
}

export function llmAvailable(): boolean {
  return llmProvider() !== null && process.env.LLM_DISABLED !== "1";
}

/** Groq's OpenAI-compatible chat endpoint, called with plain fetch. Free tier: cost recorded as $0. */
async function groqChat(system: string, user: string, json: boolean): Promise<{ text: string; usage: { input_tokens: number; output_tokens: number } }> {
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: llmModel(),
      temperature: 0,
      max_tokens: 2000,
      ...(llmModel().includes("gpt-oss") ? { reasoning_effort: "low" } : {}),
      ...(json ? { response_format: { type: "json_object" } } : {}),
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`groq ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { choices: Array<{ message: { content: string } }>; usage?: { prompt_tokens: number; completion_tokens: number } };
  return { text: j.choices[0]?.message.content ?? "", usage: { input_tokens: j.usage?.prompt_tokens ?? 0, output_tokens: j.usage?.completion_tokens ?? 0 } };
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  if (!client) {
    client = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY,
      // Explicit base URL so a developer's shell setting can't reroute production calls.
      baseURL: process.env.WHISTLE_ANTHROPIC_BASE_URL || "https://api.anthropic.com",
      maxRetries: 2,
      timeout: 60_000,
    });
  }
  return client;
}

export async function spentTodayUsd(): Promise<number> {
  const row = await get<{ s: number }>("SELECT COALESCE(SUM(cost_usd),0) AS s FROM llm_usage WHERE created_at >= ?", new Date(Date.now() - 86400000).toISOString());
  return row?.s ?? 0;
}

export async function spentTotalUsd(): Promise<{ usd: number; calls: number; input: number; output: number }> {
  return (await get<{ usd: number; calls: number; input: number; output: number }>(
    "SELECT COALESCE(SUM(cost_usd),0) AS usd, COUNT(*) AS calls, COALESCE(SUM(input_tokens),0) AS input, COALESCE(SUM(output_tokens),0) AS output FROM llm_usage",
  ))!;
}

async function budgetOk(ref: string | null): Promise<boolean> {
  const daily = Number(process.env.LLM_DAILY_BUDGET_USD ?? "2");
  if ((await spentTodayUsd()) >= daily) return false;
  if (ref) {
    const perChallenge = Number(process.env.LLM_MAX_CALLS_PER_CHALLENGE ?? "4");
    const n = (await get<{ n: number }>("SELECT COUNT(*) AS n FROM llm_usage WHERE ref = ?", ref))?.n ?? 0;
    if (n >= perChallenge) return false;
  }
  return true;
}

async function record(purpose: string, model: string, ref: string | null, usage: { input_tokens: number; output_tokens: number }): Promise<void> {
  const p = llmProvider() === "groq" ? { in: 0, out: 0 } : PRICES[model] ?? PRICES["claude-sonnet-5-5"]!;
  const cost = (usage.input_tokens * p.in + usage.output_tokens * p.out) / 1e6;
  await run(
    "INSERT INTO llm_usage (purpose, model, ref, input_tokens, output_tokens, cost_usd, created_at) VALUES (?,?,?,?,?,?,?)",
    purpose,
    model,
    ref,
    usage.input_tokens,
    usage.output_tokens,
    cost,
    nowIso(),
  );
}

const PARSE_SYSTEM = `You convert one chat message into a structured crypto price challenge draft for a referee bot.
Rules:
- Only extract what the message says. Never invent a token, price, date, time or time zone.
- "token" is the ticker or Solana mint as written (no $). Prices are USD.
- kind: "above"/"below" for a price level; "pct_change" for "up/down X%"; "outperform" when one token should beat another.
- mode for above/below: "at" when the claim is about the price at the deadline moment ("on Friday 8pm", "closes above");
  "anytime" when the price only needs to get there before the deadline ("by Friday", "before", "sometime this week");
  null when the message does not make it clear (e.g. "BONK hits 0.00003 Friday").
- Resolve weekday and relative dates against the reference date given, in the user's local calendar.
  Put a duration ("in 3 hours") in relative_minutes instead.
- If the date is vague ("next week", "soon", "end of the week") set date_vague=true and leave date/time null.
- tz only if the message names one (WIB, UTC, SGT, an IANA zone, a city); otherwise null.
- Messages may be in English or Indonesian ("di atas"=above, "di bawah"=below, "tembus"=break above, "besok"=tomorrow,
  "Jumat"=Friday, "jam 8 malam"=20:00, decimal commas like 0,00003 mean 0.00003). Set lang accordingly.
- If the message is not a checkable price claim, set is_challenge=false.`;

export async function llmParse(text: string, nowMs: number, refTz: string, ref: string | null): Promise<Draft | null> {
  if (!llmAvailable() || !(await budgetOk(ref))) return null;
  const model = llmModel();
  const refDate = new Intl.DateTimeFormat("en-CA", { timeZone: refTz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "long" }).format(new Date(nowMs));
  const userMsg = `Reference: now is ${new Date(nowMs).toISOString()} (UTC). Today's local date in ${refTz} is ${refDate}.\nMessage: <<<${text.slice(0, 500)}>>>`;
  if (llmProvider() === "groq") {
    try {
      const sys = `${PARSE_SYSTEM}\nAnswer with one JSON object only, matching this JSON Schema:\n${JSON.stringify(z.toJSONSchema(DraftSchema))}`;
      const res = await groqChat(sys, userMsg, true);
      await record("parse", model, ref, res.usage);
      const ok = DraftSchema.safeParse(JSON.parse(res.text));
      return ok.success ? ok.data : null; // malformed output falls back to the rule parser
    } catch (e) {
      logFailure("llm.parse", ref, e);
      return null;
    }
  }
  try {
    const res = await anthropic().messages.parse({
      model,
      max_tokens: 2000,
      system: [{ type: "text", text: PARSE_SYSTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "low", format: zodOutputFormat(DraftSchema) },
      messages: [
        {
          role: "user",
          content: userMsg,
        },
      ],
    });
    await record("parse", model, ref, res.usage);
    if (res.stop_reason === "refusal") return null;
    return res.parsed_output ?? null;
  } catch (e) {
    logFailure("llm.parse", ref, e);
    return null;
  }
}

const EXPLAIN_SYSTEM = `You write the 1-2 sentence explanation under a referee verdict in a Telegram group.
Write it in the language named on the first line of the user message.
Use ONLY numbers that appear in the JSON facts, copied as written. Do not compute new numbers, percentages or dates.
Do not mention internal codes (WIN_A, WIN_B, pool ids, field names); state the price at the deadline against the threshold, then whether the claim held.
Do not predict prices, give advice or use the words bet, wager or gamble. Plain, friendly, no emojis, no markdown.`;

/** Returns an LLM explanation that passed the number guard, or null. */
export async function llmExplain(
  facts: Record<string, unknown>,
  lang: "en" | "id",
  ref: string,
): Promise<{ text: string; guard: ReturnType<typeof guardExplanation> } | null> {
  if (!llmAvailable() || !(await budgetOk(ref))) return null;
  const model = llmModel();
  const userMsg = `Language: ${lang === "id" ? "Indonesian" : "English"}.\nFacts:\n${JSON.stringify(facts)}`;
  if (llmProvider() === "groq") {
    try {
      const res = await groqChat(EXPLAIN_SYSTEM, userMsg, false);
      await record("explain", model, ref, res.usage);
      const text = res.text.trim();
      return { text, guard: guardExplanation(text, facts) };
    } catch (e) {
      logFailure("llm.explain", ref, e);
      return null;
    }
  }
  try {
    const res = await anthropic().messages.create({
      model,
      max_tokens: 1000,
      system: [{ type: "text", text: EXPLAIN_SYSTEM, cache_control: { type: "ephemeral" } }],
      output_config: { effort: "low" },
      messages: [
        {
          role: "user",
          content: userMsg,
        },
      ],
    });
    await record("explain", model, ref, res.usage);
    if (res.stop_reason === "refusal") return null;
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
    const guard = guardExplanation(text, facts);
    return { text, guard };
  } catch (e) {
    logFailure("llm.explain", ref, e);
    return null;
  }
}
