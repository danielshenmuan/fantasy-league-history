import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { buildAuthorizeUrl } from "@/lib/yahoo/client";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH, safeNext } from "@/lib/yahoo/oauth";

export async function GET(req: Request) {
  const clientId = process.env.YAHOO_CLIENT_ID;
  const redirectUri = process.env.YAHOO_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return NextResponse.json(
      { error: "Yahoo OAuth not configured on this server" },
      { status: 503 },
    );
  }

  // Preserve the league URL, or the page, the user was on
  const url = new URL(req.url);
  const leagueInput = url.searchParams.get("league") ?? "";
  const next = safeNext(url.searchParams.get("next"));

  // A one-time nonce, checked on the way back, so nobody can sign a visitor in as someone else.
  const nonce = crypto.randomUUID();
  (await cookies()).set(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: OAUTH_NONCE_PATH,
    maxAge: 10 * 60,
  });

  const state = Buffer.from(JSON.stringify({ league: leagueInput, next, nonce })).toString("base64url");

  const authUrl = buildAuthorizeUrl({
    clientId,
    redirectUri,
    state,
  });

  return NextResponse.redirect(authUrl);
}
