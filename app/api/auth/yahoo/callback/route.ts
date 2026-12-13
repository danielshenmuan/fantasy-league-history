import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { exchangeCode } from "@/lib/yahoo/client";
import { setSession } from "@/lib/session";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH, safeNext } from "@/lib/yahoo/oauth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const stateRaw = url.searchParams.get("state") ?? "";
  const error = url.searchParams.get("error");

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
