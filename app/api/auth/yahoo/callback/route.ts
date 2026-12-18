import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCode } from "@/lib/yahoo/client";
import { setSession } from "@/lib/session";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH, safeNext } from "@/lib/yahoo/oauth";
import { PLUGIN_STATE_PREFIX, parsePluginState, pluginCodePage } from "@/lib/yahoo/plugin-auth";
import { finishFromYahoo, MCP_STATE_PREFIX } from "@/lib/mcp/oauth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state") ?? "";
  const error = url.searchParams.get("error");

  // WEB-28: hosted connector sign-in (ChatGPT, claude.ai): back to the AI app with a sealed code; no site session is created.
  if (stateRaw.startsWith(MCP_STATE_PREFIX)) {
    const jar = await cookies();
    const expected = jar.get(OAUTH_NONCE_COOKIE)?.value;
    jar.set(OAUTH_NONCE_COOKIE, "", { path: OAUTH_NONCE_PATH, maxAge: 0 });
    return finishFromYahoo(req, stateRaw, error ? null : code, expected);
  }

  // Plugin sign-in: show the code to paste into Claude; no site session is created.
  if (stateRaw.startsWith(PLUGIN_STATE_PREFIX)) {
    const jar = await cookies();
    const expected = jar.get(OAUTH_NONCE_COOKIE)?.value;
    jar.set(OAUTH_NONCE_COOKIE, "", { path: OAUTH_NONCE_PATH, maxAge: 0 });
    if (error || !code) return pluginCodePage(null, "Yahoo didn't send a code. Please start again from your AI chat.");
    const ps = parsePluginState(stateRaw);
    if (!expected || !ps || ps.nonce !== expected) {
      return pluginCodePage(null, "This sign-in link expired or was opened in a different browser. Please start again from your AI chat.");
    }
    return pluginCodePage(code, undefined, ps.handoff);
  }

  let state: { league?: string; next?: string; nonce?: string } = {};
  try {
    state = JSON.parse(Buffer.from(stateRaw, "base64url").toString());
  } catch {
    // no state
  }
  const next = safeNext(state.next);

  const fail = (reason: string) => {
    const base = new URL(next || "/", req.url);
    base.searchParams.set("auth_error", reason);
    return NextResponse.redirect(base);
  };

  if (error || !code) return fail(error ?? "no_code");

  const jar = await cookies();
  const expected = jar.get(OAUTH_NONCE_COOKIE)?.value;
  jar.set(OAUTH_NONCE_COOKIE, "", { path: OAUTH_NONCE_PATH, maxAge: 0 });
  if (!expected || state.nonce !== expected) return fail("state_mismatch");

  const clientId = process.env.YAHOO_CLIENT_ID!;
  const clientSecret = process.env.YAHOO_CLIENT_SECRET!;
  const redirectUri = process.env.YAHOO_REDIRECT_URI!;

  try {
    const tokens = await exchangeCode({
      clientId,
      clientSecret,
      redirectUri,
      code,
    });

    await setSession(tokens);

    const dest = new URL(next || "/", req.url);
    if (state.league) dest.searchParams.set("league", state.league);
    return NextResponse.redirect(dest);
  } catch (err) {
    console.error("[auth/callback] token exchange failed:", err instanceof Error ? err.message.slice(0, 200) : err);
    return fail("exchange_failed");
  }
}
