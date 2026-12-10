/**
 * Whistle MCP server (stdio). Lets any agent ask the referee for a verdict.
 * Tools: resolve (run rule v1 on a past deadline), get_verdict (API verdicts and bot challenges), rules.
 * Run: npm run mcp
 */
import { loadEnv } from "../env";
loadEnv();

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ResolveRequest, resolveRequest, getApiVerdict, ResolveError } from "../agent/resolve-api";
import { getChallenge } from "../agent/store";
import { getRules, CURRENT_RULE_VERSION } from "../core/rules";

const server = new McpServer({ name: "whistle", version: "0.1.0" });

const json = (x: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(x, null, 2) }] });
const fail = (msg: string) => ({ content: [{ type: "text" as const, text: msg }], isError: true });

server.registerTool(
  "resolve",
  {
    title: "Resolve a price claim",
    description:
      "Settle a crypto price claim about a Solana token after its deadline, using Whistle rule v1 on CoinGecko onchain minute data. Returns WIN_A (claim held), WIN_B (claim failed) or NO_CONTEST with every number and API call used. The deadline must be at least 3 minutes in the past.",
    inputSchema: ResolveRequest.shape,
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  async (args) => {
    try {
      const r = await resolveRequest(ResolveRequest.parse(args));
      return json(r);
    } catch (e) {
      return fail(e instanceof ResolveError ? e.message : `Resolution failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  },
);

server.registerTool(
  "get_verdict",
  {
    title: "Get a verdict",
    description: "Fetch a stored verdict by API verdict_id or by Telegram challenge id.",
    inputSchema: { id: z.string().min(4) },
    annotations: { readOnlyHint: true },
  },
  async ({ id }) => {
    const v = await getApiVerdict(id);
    if (v) return json(v);
    const c = await getChallenge(id);
    if (!c) return fail("Not found.");
    return json({
      id: c.id,
      status: c.status,
      terms: c.terms_json ? JSON.parse(c.terms_json) : null,
      terms_hash: c.terms_hash,
      verdict: c.verdict_json ? JSON.parse(c.verdict_json) : null,
      verdict_hash: c.verdict_hash,
      final: c.final_json ? JSON.parse(c.final_json) : null,
      final_hash: c.final_hash,
      solana: { lock_tx: c.lock_tx, decide_tx: c.decide_tx, final_tx: c.final_tx },
    });
  },
);

server.registerTool(
  "rules",
  {
    title: "Resolution rules",
    description: "Return the thresholds of a rule version (default: current).",
    inputSchema: { version: z.string().optional() },
    annotations: { readOnlyHint: true },
  },
  async ({ version }) => json({ ...getRules(version ?? CURRENT_RULE_VERSION), requested: version ?? CURRENT_RULE_VERSION }),
);

await server.connect(new StdioServerTransport());
