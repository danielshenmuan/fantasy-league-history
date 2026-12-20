/** WEB-28: the hosted connector answers MCP with the engine's read tools, only with a valid sign-in. */
import { beforeAll, describe, expect, test } from "bun:test";
import { handleMcp, serverVersion, SERVER, type McpDeps } from "./server";
import { PLUGIN_VERSION } from "@/lib/engine/version";
import { seal } from "./seal";

const SITE = "https://site.test";
beforeAll(() => { process.env.SESSION_SECRET = "test-secret-0123456789abcdef"; });

const asked: string[] = [];
const deps: McpDeps = {
  getter: (at) => ({
    async get<T>(path: string): Promise<T> {
      asked.push(`${at} ${path}`);
      return { fantasy_content: { users: { user: { games: { game: { teams: { team: [] }, leagues: { league: [] } } } } } } } as T;
    },
  }),
};

async function call(body: unknown, token?: string) {
  const at = token ?? (await seal("access", { ch: "c", at: "Y-AT", ye: Date.now() + 3600_000 }, 3000));
  return handleMcp(new Request(`${SITE}/api/mcp`, { method: "POST", headers: { Authorization: `Bearer ${at}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }), deps);
}

describe("WEB-28 /api/mcp", () => {
  test("no or bad token: 401 pointing at the sign-in metadata", async () => {
    const r = await handleMcp(new Request(`${SITE}/api/mcp`, { method: "POST", body: "{}" }), deps);
    expect(r.status).toBe(401);
    expect(r.headers.get("www-authenticate")).toContain(`resource_metadata="${SITE}/.well-known/oauth-protected-resource/api/mcp"`);
    expect((await call({ jsonrpc: "2.0", id: 1, method: "ping" }, "fs1.nope.nope")).status).toBe(401);
  });

  test("initialize, then tools/list has only read tools (no sign-in, no status alerts)", async () => {
    const init = (await (await call({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json()) as { result: { protocolVersion: string; capabilities: object } };
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(init.result.capabilities).toEqual({ tools: {} });
    const list = (await (await call({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json()) as { result: { tools: { name: string; annotations: { readOnlyHint: boolean } }[] } };
    const names = list.result.tools.map((t) => t.name);
    expect(names).toContain("yahoo_analyze_matchup");
    expect(names).toContain("yahoo_my_teams");
    for (const n of ["yahoo_sign_in", "yahoo_finish_sign_in", "yahoo_sign_out", "yahoo_connection", "yahoo_status_changes"]) expect(names).not.toContain(n);
    expect(list.result.tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  test("tools/call reads Yahoo with the token's own Yahoo access and adds the attribution", async () => {
    asked.length = 0;
    const r = (await (await call({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "yahoo_my_teams", arguments: {} } })).json()) as { result: { content: { text: string }[] } };
    const out = JSON.parse(r.result.content[0].text);
    expect(out.teams).toEqual([]);
    expect(out.attribution).toContain("Yahoo Fantasy");
    expect(asked.every((a) => a.startsWith("Y-AT "))).toBe(true);
  });

  test("notifications get 202; unknown tools and methods are errors", async () => {
    expect((await call({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const unknown = (await (await call({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "yahoo_sign_out" } })).json()) as { error: { code: number } };
    expect(unknown.error.code).toBe(-32602);
    const nomethod = (await (await call({ jsonrpc: "2.0", id: 5, method: "resources/list" })).json()) as { error: { code: number } };
    expect(nomethod.error.code).toBe(-32601);
  });
});

describe("connector version", () => {
  test("plugin version plus the deploy's short commit", () => {
    expect(serverVersion("c14f5a2a1b2c3d4e5f60718293a4b5c6d7e8f901", "0.6.0")).toBe("0.6.0+c14f5a2");
  });
  test("no commit or junk: marked local, never echoed", () => {
    expect(serverVersion(undefined, "0.6.0")).toBe("0.6.0+local");
    expect(serverVersion("", "0.6.0")).toBe("0.6.0+local");
    expect(serverVersion("<script>", "0.6.0")).toBe("0.6.0+local");
  });
  test("initialize reports it", async () => {
    expect(SERVER.version.startsWith(`${PLUGIN_VERSION}+`)).toBe(true);
    const r = await call({ jsonrpc: "2.0", id: 9, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    expect((await r.json()).result.serverInfo.version).toBe(SERVER.version);
  });
});
