/**
 * Sign-in for the Fantasy Analyst plugin (Daniel, Dec 13: "Site swaps the sign-in code").
 * The plugin never sees our client secret: the user signs in with Yahoo, the site shows
 * the one-time code, the plugin sends it to /api/plugin/yahoo/token and the site swaps it.
 * Nothing is stored, and no request or response body is logged.
 */
import { NextResponse } from "next/server";

export const PLUGIN_STATE_PREFIX = "plugin.";

/**
 * WEB-16: an optional hand-off back to the plugin on the user's own computer (the loopback pattern apps use for sign-in,
 * RFC 8252). The plugin listens on 127.0.0.1:`port` and checks `n`, a random value only it knows. Never any other host.
 */
export type Handoff = { port: number; n: string };
export function cleanHandoff(port: unknown, n: unknown): Handoff | null {
  const p = typeof port === "string" && /^\d{4,5}$/.test(port) ? Number(port) : NaN;
  if (!(p >= 1024 && p <= 65535)) return null;
  if (typeof n !== "string" || !/^[A-Za-z0-9]{16,64}$/.test(n)) return null;
  return { port: p, n };
}
/** The OAuth state for a plugin sign-in: `plugin.<cookie nonce>[.<port>.<n>]`. */
export function pluginState(nonce: string, h: Handoff | null): string {
  return `${PLUGIN_STATE_PREFIX}${nonce}${h ? `.${h.port}.${h.n}` : ""}`;
}
/** Reads a plugin state back; a hand-off part that does not check out is dropped (the code page still works). */
export function parsePluginState(raw: string): { nonce: string; handoff: Handoff | null } | null {
  if (!raw.startsWith(PLUGIN_STATE_PREFIX)) return null;
  const [nonce, port, n, ...rest] = raw.slice(PLUGIN_STATE_PREFIX.length).split(".");
  if (!nonce) return null;
  return { nonce, handoff: rest.length === 0 && port !== undefined ? cleanHandoff(port, n) : null };
}
/** Where the browser hands the code to the plugin: always 127.0.0.1, never a host from the request. */
export function loopbackUrl(h: Handoff, code: string): string {
  const u = new URL(`http://127.0.0.1:${h.port}/yahoo/callback`);
  u.searchParams.set("code", code);
  u.searchParams.set("n", h.n);
  return u.toString();
}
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

/**
 * The page the user lands on after signing in for the plugin: the code and a copy button. WEB-16: with a hand-off, the
 * browser then goes to the plugin on this computer by itself; the code stays on the page in case that does not happen.
 * WEB-18: `location.assign`, not `replace`, so when the plugin is not listening (closed, or Claude not running) Back
 * brings this page and its code back.
 */
export function pluginCodePage(code: string | null, problem?: string, handoff?: Handoff | null): Response {
  const send = code && handoff ? loopbackUrl(handoff, code) : null;
  const copyJs = "var c=document.getElementById('c');var b=this;function sel(){var r=document.createRange();r.selectNodeContents(c);var s=getSelection();s.removeAllRanges();s.addRange(r);}" +
    "if(navigator.clipboard){navigator.clipboard.writeText(c.textContent).then(function(){b.textContent='Copied';},function(){sel();b.textContent='Selected: copy it';});}else{sel();b.textContent='Selected: copy it';}";
  const inner = code
    ? `<h1>Yahoo is connected</h1>
${send ? `<p id="s"><b>Sending it back to your AI chat on this computer…</b> If your browser then says it can't reach 127.0.0.1, press Back, copy the code below and paste it into your AI chat instead.</p>` : `<p>Copy this code and paste it back into your AI chat. It works once and expires in a few minutes.</p>`}
<div class="code"><code id="c">${esc(code)}</code><button onclick="${copyJs}">Copy code</button></div>
<p class="small">The site keeps no copy of this code or of your Yahoo data. You can close this tab once your AI chat says Yahoo is connected.</p>${send ? `
<script>setTimeout(function(){location.assign(${JSON.stringify(send).replace(/</g, "\\u003c")});},700);</script>` : ""}`
    : `<h1>Yahoo sign-in didn't finish</h1><p>${esc(problem ?? "Please start again from your AI chat.")}</p>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Connect Yahoo to your AI chat</title>
<style>body{font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;max-width:34rem;margin:4rem auto;padding:0 1.5rem;color:#1d1d1f}
h1{font-size:1.6rem}.code{display:flex;gap:.75rem;align-items:center;background:#f5f5f7;border-radius:14px;padding:1rem;margin:1.5rem 0}
code{flex:1;font-size:1.1rem;word-break:break-all;user-select:all;-webkit-user-select:all}button{background:#0066cc;color:#fff;border:0;border-radius:999px;padding:.6rem 1.2rem;font-weight:600;font-size:1rem;cursor:pointer}
@media (max-width:30rem){.code{flex-direction:column;align-items:stretch}button{padding:.9rem;font-size:1.1rem}}
.small,footer{color:#7a7a7a;font-size:.85rem}footer{margin-top:3rem}a{color:#7a7a7a}</style></head>
<body>${inner}<footer>Fantasy data provided by <a href="https://sports.yahoo.com/fantasy/" target="_blank" rel="noopener noreferrer">Yahoo Fantasy</a></footer></body></html>`;
  return new Response(html, {
    status: code ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8", ...NO_STORE, "Referrer-Policy": "no-referrer" },
  });
}
