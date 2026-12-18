/**
 * WEB-28: the sign-in that ChatGPT and claude.ai use for the hosted connector (MCP authorization: OAuth 2.1 with PKCE,
 * dynamic client registration, RFC 8414 / RFC 9728 metadata). The site is the authorization server; the user signs in with
 * Yahoo in the middle. Every value is sealed (seal.ts), so nothing is stored: the token the AI app holds IS the user's Yahoo
 * token, encrypted so only this site can read it.
 */
import { exchangeCode, buildAuthorizeUrl, type YahooTokens } from "@/lib/yahoo/client";
import { seal, unseal } from "./seal";

export const MCP_PATH = "/api/mcp";
export const MCP_STATE_PREFIX = "mcp.";
export const OAUTH_BASE = "/api/mcp/oauth";
const NO_STORE = { "Cache-Control": "no-store" } as const;
const YAHOO_TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";

/** Lifetimes in seconds. A client registration lasts as long as the AI app keeps it; Yahoo refresh tokens are long-lived. */
const TTL = { client: 10 * 365 * 86400, flow: 10 * 60, code: 5 * 60, access: 3600, refresh: 180 * 86400 };

export interface YahooAuth {
  exchange(code: string): Promise<YahooTokens>;
  refresh(refreshToken: string): Promise<YahooTokens>;
}

function yahooEnv() {
  const clientId = process.env.YAHOO_CLIENT_ID, clientSecret = process.env.YAHOO_CLIENT_SECRET, redirectUri = process.env.YAHOO_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) throw new Error("not_configured");
  return { clientId, clientSecret, redirectUri };
}

export const realYahoo: YahooAuth = {
  exchange: (code) => exchangeCode({ ...yahooEnv(), code }),
  async refresh(refreshToken) {
    const { clientId, clientSecret } = yahooEnv();
    const res = await fetch(YAHOO_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, redirect_uri: "oob", refresh_token: refreshToken, grant_type: "refresh_token" }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`yahoo_${res.status}`);
    const j = (await res.json()) as { access_token: string; refresh_token?: string; expires_in: number };
    return { access_token: j.access_token, refresh_token: j.refresh_token ?? refreshToken, expires_at: Date.now() + j.expires_in * 1000 };
  },
};

export const originOf = (req: Request) => new URL(req.url).origin;
export const resourceOf = (req: Request) => `${originOf(req)}${MCP_PATH}`;
export const resourceMetadataUrl = (req: Request) => `${originOf(req)}/.well-known/oauth-protected-resource${MCP_PATH}`;

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { ...NO_STORE, "Access-Control-Allow-Origin": "*", ...headers } });
/** A plain redirect with mutable headers, so the route can still add its cookie. */
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, ...NO_STORE } });
const oauthError = (error: string, description: string, status = 400) => json({ error, error_description: description }, status);

/** RFC 9728: where this connector's sign-in lives. */
export function protectedResourceMetadata(req: Request) {
  return json({
    resource: resourceOf(req),
    authorization_servers: [originOf(req)],
    bearer_methods_supported: ["header"],
    resource_name: "Fantasy Survivors: Yahoo league analysis",
    resource_documentation: `${originOf(req)}/connect`,
  });
}

/** RFC 8414 / OpenID-style discovery for the authorization server. */
export function authorizationServerMetadata(req: Request) {
  const o = originOf(req);
  return json({
    issuer: o,
    authorization_endpoint: `${o}${OAUTH_BASE}/authorize`,
    token_endpoint: `${o}${OAUTH_BASE}/token`,
    registration_endpoint: `${o}${OAUTH_BASE}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["yahoo.fantasy.read"],
    service_documentation: `${o}/connect`,
  });
}

/** Redirect targets an AI app may register: https anywhere, or http on the user's own computer (local MCP clients). */
export function okRedirect(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 512) return false;
  try {
    const x = new URL(u);
    if (x.hash) return false;
    return x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname));
  } catch {
    return false;
  }
}

async function sha(s: string): Promise<string> {
  return Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("base64url");
}
/** Short fingerprint of a client id, so the sign-in values stay small (Yahoo carries the state back). */
const clientHash = async (clientId: string) => (await sha(clientId)).slice(0, 22);

/** RFC 7591 dynamic client registration. The client id is the sealed registration itself: nothing to store. */
export async function register(req: Request) {
  const body = (await req.json().catch(() => null)) as { redirect_uris?: unknown; client_name?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris) ? body!.redirect_uris : [];
  if (uris.length === 0 || uris.length > 5 || !uris.every(okRedirect)) {
    return oauthError("invalid_redirect_uri", "Send 1 to 5 redirect_uris, each https (or http on localhost).");
  }
  const name = typeof body?.client_name === "string" ? body.client_name.slice(0, 80) : "AI app";
  const client_id = await seal("client", { r: uris, n: name }, TTL.client);
  return json({
    client_id,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    client_name: name,
    redirect_uris: uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  }, 201);
}

type Client = { r: string[]; n: string };

function errorPage(message: string, status = 400) {
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in problem</title><body style="font-family:system-ui;max-width:32rem;margin:3rem auto;padding:0 1rem"><h1>Sign-in problem</h1><p>${message.replace(/[<>&]/g, "")}</p><p>Go back to your AI chat and connect again.</p></body>`;
  return new Response(html, { status, headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE } });
}

/**
 * Step 1: the AI app sends the user here. Checks the client and PKCE, then sends the user to Yahoo. The sign-in in progress
 * rides in Yahoo's state, sealed; `nonce` is also set as a cookie by the route, so only the browser that started can finish.
 */
export async function authorize(req: Request, nonce: string): Promise<{ response: Response; started: boolean }> {
  const q = new URL(req.url).searchParams;
  const clientId = q.get("client_id") ?? "";
  const redirectUri = q.get("redirect_uri") ?? "";
  const client = await unseal<Client>("client", clientId);
  if (!client) return { response: errorPage("This AI app's registration is not one this site issued."), started: false };
  if (!client.r.includes(redirectUri)) return { response: errorPage("The return address does not match the AI app's registration."), started: false };
  const back = (error: string, description: string) => {
    const u = new URL(redirectUri);
    u.searchParams.set("error", error);
    u.searchParams.set("error_description", description);
    const st = q.get("state");
    if (st) u.searchParams.set("state", st);
    return { response: redirect(u.toString()), started: false };
  };
  if (q.get("response_type") !== "code") return back("unsupported_response_type", "Only response_type=code.");
  const challenge = q.get("code_challenge") ?? "";
  if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(challenge)) return back("invalid_request", "PKCE with S256 is required.");
  const state = (q.get("state") ?? "").slice(0, 512);
  let env;
  try { env = yahooEnv(); } catch { return { response: errorPage("Yahoo sign-in is not set up on this site.", 503), started: false }; }
  const flow = await seal("flow", { ch: await clientHash(clientId), r: redirectUri, cc: challenge, s: state, n: nonce }, TTL.flow);
  return { response: redirect(buildAuthorizeUrl({ clientId: env.clientId, redirectUri: env.redirectUri, state: MCP_STATE_PREFIX + flow })), started: true };
}

/**
 * Step 2, from the site's Yahoo callback: swap Yahoo's code, then send the user back to the AI app with our code, which holds
 * the Yahoo tokens sealed for 5 minutes and opens only with the app's PKCE verifier.
 */
export async function finishFromYahoo(req: Request, stateRaw: string, code: string | null, cookieNonce: string | undefined, yahoo: YahooAuth = realYahoo): Promise<Response> {
  const flow = await unseal<{ ch: string; r: string; cc: string; s: string; n: string }>("flow", stateRaw.slice(MCP_STATE_PREFIX.length));
  if (!flow) return errorPage("This sign-in link expired. Start again from your AI chat.");
  if (!cookieNonce || cookieNonce !== flow.n) return errorPage("This sign-in was opened in a different browser. Start again from your AI chat.");
  const back = new URL(flow.r);
  if (flow.s) back.searchParams.set("state", flow.s);
  back.searchParams.set("iss", originOf(req));
  if (!code) {
    back.searchParams.set("error", "access_denied");
    return redirect(back.toString());
  }
  let tokens: YahooTokens;
  try {
    tokens = await yahoo.exchange(code);
  } catch {
    back.searchParams.set("error", "server_error");
    back.searchParams.set("error_description", "Yahoo did not accept the sign-in.");
    return redirect(back.toString());
  }
  back.searchParams.set("code", await seal("code", { ch: flow.ch, r: flow.r, cc: flow.cc, y: tokens }, TTL.code));
  return redirect(back.toString());
}

async function issue(ch: string, y: YahooTokens) {
  // Our access token ends a minute before Yahoo's, so a call never reaches Yahoo with an expired token.
  const left = Math.floor((y.expires_at - Date.now()) / 1000) - 60;
  const ttl = Math.max(60, Math.min(TTL.access, left));
  return json({
    access_token: await seal("access", { ch, at: y.access_token, ye: y.expires_at }, ttl),
    token_type: "Bearer",
    expires_in: ttl,
    refresh_token: await seal("refresh", { ch, rt: y.refresh_token }, TTL.refresh),
    scope: "yahoo.fantasy.read",
  });
}

async function formOf(req: Request): Promise<URLSearchParams> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const j = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return new URLSearchParams(Object.entries(j).filter(([, v]) => typeof v === "string") as [string, string][]);
  }
  return new URLSearchParams(await req.text());
}

/** Step 3: the AI app swaps our code (with its PKCE verifier) or a refresh token for an access token. */
export async function token(req: Request, yahoo: YahooAuth = realYahoo) {
  const f = await formOf(req);
  const clientId = f.get("client_id") ?? "";
  if (!(await unseal<Client>("client", clientId))) return oauthError("invalid_client", "Unknown client_id.", 401);
  const ch = await clientHash(clientId);
  const grant = f.get("grant_type");
  if (grant === "authorization_code") {
    const c = await unseal<{ ch: string; r: string; cc: string; y: YahooTokens }>("code", f.get("code"));
    if (!c || c.ch !== ch) return oauthError("invalid_grant", "The code is unknown, expired, or for another app.");
    if (c.r !== f.get("redirect_uri")) return oauthError("invalid_grant", "redirect_uri does not match.");
    const verifier = f.get("code_verifier") ?? "";
    if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || (await sha(verifier)) !== c.cc) return oauthError("invalid_grant", "PKCE check failed.");
    return issue(ch, c.y);
  }
  if (grant === "refresh_token") {
    const r = await unseal<{ ch: string; rt: string }>("refresh", f.get("refresh_token"));
    if (!r || r.ch !== ch) return oauthError("invalid_grant", "The refresh token is unknown, expired, or for another app.");
    try {
      return issue(ch, await yahoo.refresh(r.rt));
    } catch {
      return oauthError("invalid_grant", "Yahoo refused the refresh: connect again.");
    }
  }
  return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
}

/** The Yahoo access token inside a Bearer header, or null (missing, changed, expired, or not an access token). */
export async function bearer(req: Request): Promise<{ accessToken: string; expiresAt: number } | null> {
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return null;
  const a = await unseal<{ ch: string; at: string; ye: number }>("access", m[1]);
  return a ? { accessToken: a.at, expiresAt: a.ye } : null;
}

export function unauthorized(req: Request, description = "Sign in with Yahoo to use this connector.") {
  return json({ error: "invalid_token", error_description: description }, 401, {
    "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl(req)}", error="invalid_token"`,
  });
}
