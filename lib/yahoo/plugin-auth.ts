/**
 * Sign-in for the Fantasy Analyst plugin (Daniel, Dec 13: "Site swaps the sign-in code").
 * The plugin never sees our client secret: the user signs in with Yahoo, the site shows
 * the one-time code, the plugin sends it to /api/plugin/yahoo/token and the site swaps it.
 * Nothing is stored, and no request or response body is logged.
 */
import { NextResponse } from "next/server";

export const PLUGIN_STATE_PREFIX = "plugin.";
const YAHOO_TOKEN_URL = "https://api.login.yahoo.com/oauth2/get_token";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

export function badRequest(message: string) {
  return NextResponse.json({ error: "bad_request", message }, { status: 400, headers: NO_STORE });
}

/** Best-effort per-IP limit (per server instance): 20 calls a minute. */
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, limit = 20, windowMs = 60_000): boolean {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > limit;
}

/** Yahoo authorization codes and refresh tokens: printable, no spaces, bounded length. */
export function cleanToken(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return /^[\x21-\x7e]{4,2048}$/.test(s) ? s : null;
}

/**
 * Swap a code or refresh token with Yahoo and pass the result through:
 * 200 { access_token, refresh_token, expires_in }, or Yahoo's own error status.
 */
export async function swapWithYahoo(grant: { code: string } | { refresh_token: string }) {
  const clientId = process.env.YAHOO_CLIENT_ID;
  const clientSecret = process.env.YAHOO_CLIENT_SECRET;
  const redirectUri = process.env.YAHOO_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    return NextResponse.json({ error: "not_configured" }, { status: 503, headers: NO_STORE });
  }
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    ...("code" in grant
      ? { code: grant.code, grant_type: "authorization_code" }
      : { refresh_token: grant.refresh_token, grant_type: "refresh_token" }),
  });
  let res: Response;
  try {
    res = await fetch(YAHOO_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "yahoo_unreachable" }, { status: 502, headers: NO_STORE });
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    // Yahoo answers 400/401 with { error: "invalid_grant" } for used, expired or revoked grants.
    const status = res.status === 400 && json.error === "invalid_grant" ? 401 : res.status;
    return NextResponse.json(
      { error: typeof json.error === "string" ? json.error : "yahoo_error" },
      { status, headers: NO_STORE },
    );
  }
  return NextResponse.json(
    {
      access_token: json.access_token,
      refresh_token: json.refresh_token ?? ("refresh_token" in grant ? grant.refresh_token : undefined),
      expires_in: json.expires_in,
    },
    { headers: NO_STORE },
  );
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** The page the user lands on after signing in for the plugin: the code, a copy button, nothing else. */
export function pluginCodePage(code: string | null, problem?: string): Response {
  const inner = code
    ? `<h1>Yahoo is connected</h1>
<p>Copy this code and paste it into Claude. It works once and expires in a few minutes.</p>
<div class="code"><code id="c">${esc(code)}</code><button onclick="navigator.clipboard.writeText(document.getElementById('c').textContent).then(()=>{this.textContent='Copied'})">Copy</button></div>
<p class="small">The site keeps no copy of this code or of your Yahoo data. You can close this tab after pasting.</p>`
    : `<h1>Yahoo sign-in didn't finish</h1><p>${esc(problem ?? "Please start again from Claude.")}</p>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Connect Yahoo to Claude</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem;color:#1d1d1f}
h1{font-size:1.6rem}.code{display:flex;gap:.75rem;align-items:center;background:#f5f5f7;border-radius:14px;padding:1rem;margin:1.5rem 0}
code{flex:1;font-size:1.1rem;word-break:break-all}button{background:#0066cc;color:#fff;border:0;border-radius:999px;padding:.5rem 1.1rem;font-weight:600;cursor:pointer}
.small,footer{color:#7a7a7a;font-size:.85rem}footer{margin-top:3rem}a{color:#7a7a7a}</style></head>
<body>${inner}<footer>Fantasy data provided by <a href="https://sports.yahoo.com/fantasy/" target="_blank" rel="noopener noreferrer">Yahoo Fantasy</a></footer></body></html>`;
  return new Response(html, {
    status: code ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE, "Referrer-Policy": "no-referrer" },
  });
}
