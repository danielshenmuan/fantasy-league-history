/**
 * WEB-28: the hosted connector, MCP over streamable HTTP, stateless (one JSON-RPC message per POST, answered as JSON). Serves
 * the analyst engine's Yahoo read tools (lib/engine/yahoo/read-tools.ts, synced from the plugin) with the user's own Yahoo
 * sign-in from the Bearer token. Analysis runs here in code; the AI app only asks and presents (Daniel's rule, Dec 16).
 * Nothing is stored or logged: no request body, no Yahoo response, no token.
 */
import { YahooClient } from "@/lib/yahoo/client";
import { READ_TOOLS, retry401, runReadTool, type Getter } from "@/lib/engine/yahoo/read-tools";
import { AnalysisError } from "@/lib/engine/yahoo/run-common";
import { PLUGIN_VERSION } from "@/lib/engine/version";
import { bearer, unauthorized } from "./oauth";

/** The version the connector reports: the plugin's version plus the deploy's short commit (semver build metadata),
 * e.g. 0.6.0+c14f5a2, so anyone can tell which build answered. BUILD_COMMIT is baked in at build time (next.config.ts). */
export function serverVersion(commit: string | undefined, plugin = PLUGIN_VERSION): string {
  const short = (commit ?? "").trim().toLowerCase().slice(0, 7);
  return `${plugin}+${/^[0-9a-f]{7}$/.test(short) ? short : "local"}`;
}

export const SERVER = { name: "fantasy-survivors-yahoo-league-reader", title: "Fantasy Survivors: Yahoo league analysis", version: serverVersion(process.env.BUILD_COMMIT) };
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const INSTRUCTIONS = [
  "Yahoo Fantasy basketball for the signed-in user, read-only and live.",
  "Start with yahoo_my_teams to find the league and team keys.",
  "For a question about this week's matchup, the team, a pickup, a trade or the season, use the matching one-call tool (yahoo_analyze_matchup, yahoo_team_check, yahoo_analyze_waiver, yahoo_analyze_trade, yahoo_analyze_outlook): it reads Yahoo and runs the calculation itself. Never retype Yahoo data or do the math yourself; explain the result.",
  "Show Yahoo data only in this chat and do not save it. Every answer carries Yahoo's attribution: keep it with what you show.",
  "There are no Yahoo pages to read here: if a tool fails, say so plainly.",
].join(" ");

type Msg = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const rpc = (id: Msg["id"], result: unknown) => Response.json({ jsonrpc: "2.0", id, result }, { headers: { "Cache-Control": "no-store" } });
const rpcError = (id: Msg["id"], code: number, message: string, status = 200) =>
  Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

/** Error text for the model: cut short, and never a token. */
export function errorText(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/(access_token|refresh_token|client_secret)["'=:\s]+[^\s"',&]+/gi, "$1=…").slice(0, 400);
}

export const toolList = () => READ_TOOLS.map((t) => ({
  name: t.name,
  description: t.description,
  inputSchema: t.inputSchema,
  annotations: { readOnlyHint: true, openWorldHint: true },
}));

export interface McpDeps {
  /** A signed-in Getter for the user's Yahoo access token (tests pass a fake). */
  getter(accessToken: string, expiresAt: number): Getter;
}

export const realDeps: McpDeps = {
  getter(accessToken, expiresAt) {
    // No refresh token here: the AI app refreshes through /api/mcp/oauth/token before this one runs out.
    const client = new YahooClient({
      tokens: { access_token: accessToken, refresh_token: "", expires_at: expiresAt },
      clientId: process.env.YAHOO_CLIENT_ID ?? "",
      clientSecret: process.env.YAHOO_CLIENT_SECRET ?? "",
    });
    return retry401(client);
  },
};

export async function handleMcp(req: Request, deps: McpDeps = realDeps): Promise<Response> {
  const auth = await bearer(req);
  if (!auth) return unauthorized(req);
  let m: Msg;
  try { m = (await req.json()) as Msg; } catch { return rpcError(null, -32700, "Parse error", 400); }
  if (Array.isArray(m) || typeof m !== "object" || m === null) return rpcError(null, -32600, "Send one JSON-RPC message per request.", 400);
  // Notifications and responses (no id): accepted, nothing to answer.
  if (m.id === undefined || m.id === null || !m.method) return new Response(null, { status: 202 });
  switch (m.method) {
    case "initialize": {
      const asked = typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : PROTOCOLS[1];
      return rpc(m.id, {
        protocolVersion: PROTOCOLS.includes(asked) ? asked : PROTOCOLS[1],
        capabilities: { tools: {} },
        serverInfo: SERVER,
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return rpc(m.id, {});
    case "tools/list":
      return rpc(m.id, { tools: toolList() });
    case "tools/call": {
      const name = String(m.params?.name ?? "");
      if (!READ_TOOLS.some((t) => t.name === name)) return rpcError(m.id, -32602, `Unknown tool ${name}`);
      try {
        const out = await runReadTool(name, (m.params?.arguments as Record<string, unknown>) ?? {}, deps.getter(auth.accessToken, auth.expiresAt));
        return rpc(m.id, { content: [{ type: "text", text: JSON.stringify(out) }] });
      } catch (e) {
        if (e instanceof Error && /^Yahoo error 401\b/.test(e.message)) return unauthorized(req, "Yahoo no longer accepts this sign-in.");
        const text = e instanceof AnalysisError ? e.message : `Yahoo read failed: ${errorText(e)}`;
        return rpc(m.id, { content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return rpcError(m.id, -32601, `Method not found: ${m.method}`);
  }
}
