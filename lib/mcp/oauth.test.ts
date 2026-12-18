/** WEB-28: the hosted connector's sign-in stores nothing and only opens values it sealed, for the right app, in time. */
import { beforeAll, describe, expect, test } from "bun:test";
import { authorize, authorizationServerMetadata, bearer, finishFromYahoo, MCP_STATE_PREFIX, okRedirect, protectedResourceMetadata, register, token, type YahooAuth } from "./oauth";
import { seal, unseal } from "./seal";

const SITE = "https://site.test";
const CB = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(20) + "-verifier-abcdefghijklmnopqrstuvwxyz0123";
const challenge = async (v: string) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v))).toString("base64url");

const yahoo: YahooAuth = {
  exchange: async (code) => { if (code !== "yahoo-code") throw new Error("bad"); return { access_token: "Y-AT", refresh_token: "Y-RT", expires_at: Date.now() + 3600_000 }; },
  refresh: async (rt) => { if (rt !== "Y-RT") throw new Error("bad"); return { access_token: "Y-AT2", refresh_token: "Y-RT", expires_at: Date.now() + 3600_000 }; },
};

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-0123456789abcdef";
  process.env.YAHOO_CLIENT_ID = "cid";
  process.env.YAHOO_CLIENT_SECRET = "csecret";
  process.env.YAHOO_REDIRECT_URI = `${SITE}/api/auth/yahoo/callback`;
});

async function registered(uris = [CB]) {
  const r = await register(new Request(`${SITE}/api/mcp/oauth/register`, { method: "POST", body: JSON.stringify({ redirect_uris: uris, client_name: "Claude" }) }));
  return (await r.json()) as { client_id: string };
}

async function fullFlow() {
  const { client_id } = await registered();
  const q = new URLSearchParams({ client_id, redirect_uri: CB, response_type: "code", code_challenge: await challenge(VERIFIER), code_challenge_method: "S256", state: "app-state" });
  const a = await authorize(new Request(`${SITE}/api/mcp/oauth/authorize?${q}`), "nonce1");
  expect(a.started).toBe(true);
  const toYahoo = new URL(a.response.headers.get("location")!);
  expect(toYahoo.hostname).toBe("api.login.yahoo.com");
  const state = toYahoo.searchParams.get("state")!;
  expect(state.startsWith(MCP_STATE_PREFIX)).toBe(true);
  const back = await finishFromYahoo(new Request(`${SITE}/api/auth/yahoo/callback`), state, "yahoo-code", "nonce1", yahoo);
  const toApp = new URL(back.headers.get("location")!);
  return { client_id, toApp, state };
}

const tokenReq = (body: Record<string, string>) => new Request(`${SITE}/api/mcp/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });

describe("WEB-28 hosted connector sign-in", () => {
  test("metadata points the AI app at this site", async () => {
    const pr = await (await protectedResourceMetadata(new Request(`${SITE}/.well-known/oauth-protected-resource`))).json();
    expect(pr).toMatchObject({ resource: `${SITE}/api/mcp`, authorization_servers: [SITE] });
    const as = await (await authorizationServerMetadata(new Request(`${SITE}/.well-known/oauth-authorization-server`))).json();
    expect(as).toMatchObject({ issuer: SITE, code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] });
  });

  test("registration takes https (or localhost http) return addresses only", async () => {
    expect(okRedirect("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(okRedirect("http://localhost:6274/cb")).toBe(true);
    expect(okRedirect("http://evil.test/cb")).toBe(false);
    expect(okRedirect("javascript:alert(1)")).toBe(false);
    const bad = await register(new Request(`${SITE}/r`, { method: "POST", body: JSON.stringify({ redirect_uris: ["http://evil.test/cb"] }) }));
    expect(bad.status).toBe(400);
  });

  test("full flow: register, Yahoo, code with PKCE, tokens, refresh", async () => {
    const { client_id, toApp } = await fullFlow();
    expect(toApp.origin + toApp.pathname).toBe(CB);
    expect(toApp.searchParams.get("state")).toBe("app-state");
    expect(toApp.searchParams.get("iss")).toBe(SITE);
    const code = toApp.searchParams.get("code")!;
    expect(code).not.toContain("Y-AT"); // sealed, not readable

    const t = await token(tokenReq({ grant_type: "authorization_code", code, redirect_uri: CB, client_id, code_verifier: VERIFIER }), yahoo);
    expect(t.status).toBe(200);
    const tj = (await t.json()) as { access_token: string; refresh_token: string; expires_in: number; token_type: string };
    expect(tj.token_type).toBe("Bearer");
    expect(tj.expires_in).toBeGreaterThan(3000);
    expect(JSON.stringify(tj)).not.toContain("Y-RT");

    const b = await bearer(new Request(`${SITE}/api/mcp`, { headers: { Authorization: `Bearer ${tj.access_token}` } }));
    expect(b?.accessToken).toBe("Y-AT");
    // The refresh token is not an access token.
    expect(await bearer(new Request(`${SITE}/api/mcp`, { headers: { Authorization: `Bearer ${tj.refresh_token}` } }))).toBeNull();

    const r = await token(tokenReq({ grant_type: "refresh_token", refresh_token: tj.refresh_token, client_id }), yahoo);
    const rj = (await r.json()) as { access_token: string };
    expect((await bearer(new Request(`${SITE}/api/mcp`, { headers: { Authorization: `Bearer ${rj.access_token}` } })))?.accessToken).toBe("Y-AT2");
  });

  test("a wrong PKCE verifier, another app, or another return address gets no token", async () => {
    const { client_id, toApp } = await fullFlow();
    const code = toApp.searchParams.get("code")!;
    const other = (await registered(["https://chatgpt.com/cb"])).client_id;
    const wrongVerifier = await token(tokenReq({ grant_type: "authorization_code", code, redirect_uri: CB, client_id, code_verifier: "x".repeat(50) }), yahoo);
    expect(wrongVerifier.status).toBe(400);
    const wrongApp = await token(tokenReq({ grant_type: "authorization_code", code, redirect_uri: CB, client_id: other, code_verifier: VERIFIER }), yahoo);
    expect(((await wrongApp.json()) as { error: string }).error).toBe("invalid_grant");
    const wrongUri = await token(tokenReq({ grant_type: "authorization_code", code, redirect_uri: "https://chatgpt.com/cb", client_id, code_verifier: VERIFIER }), yahoo);
    expect(wrongUri.status).toBe(400);
    const noClient = await token(tokenReq({ grant_type: "authorization_code", code, redirect_uri: CB, client_id: "made-up", code_verifier: VERIFIER }), yahoo);
    expect(noClient.status).toBe(401);
  });

  test("the finish only works in the browser that started, and before the link expires", async () => {
    const { state } = await fullFlow();
    const otherBrowser = await finishFromYahoo(new Request(`${SITE}/cb`), state, "yahoo-code", "someone-else", yahoo);
    expect(otherBrowser.status).toBe(400);
    expect(await otherBrowser.text()).toContain("different browser");
    const expired = await seal("flow", { ch: "x", r: CB, cc: "c", s: "", n: "n" }, 600, Date.now() - 3600_000);
    expect((await finishFromYahoo(new Request(`${SITE}/cb`), MCP_STATE_PREFIX + expired, "yahoo-code", "n", yahoo)).status).toBe(400);
  });

  test("authorize refuses an unknown app or return address without redirecting, and requires S256", async () => {
    const bad = await authorize(new Request(`${SITE}/a?client_id=nope&redirect_uri=${encodeURIComponent(CB)}`), "n");
    expect(bad.response.status).toBe(400);
    const { client_id } = await registered();
    const otherUri = await authorize(new Request(`${SITE}/a?${new URLSearchParams({ client_id, redirect_uri: "https://evil.test/cb", response_type: "code" })}`), "n");
    expect(otherUri.response.status).toBe(400);
    const plain = await authorize(new Request(`${SITE}/a?${new URLSearchParams({ client_id, redirect_uri: CB, response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "plain" })}`), "n");
    expect(new URL(plain.response.headers.get("location")!).searchParams.get("error")).toBe("invalid_request");
  });

  test("sealed values: changed, expired or of another kind never open", async () => {
    const v = await seal("access", { at: "x" }, 60);
    expect(await unseal("access", v)).toMatchObject({ at: "x" });
    expect(await unseal("refresh", v)).toBeNull();
    const parts = v.split(".");
    const flipped = [parts[0], parts[1], parts[2].slice(0, -2) + (parts[2].endsWith("A") ? "BB" : "AA")].join(".");
    expect(await unseal("access", flipped)).toBeNull();
    expect(await unseal("access", await seal("access", { at: "x" }, 60, Date.now() - 120_000))).toBeNull();
  });
});
