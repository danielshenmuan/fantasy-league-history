import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { buildAuthorizeUrl } from "@/lib/yahoo/client";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH } from "@/lib/yahoo/oauth";
import { PLUGIN_STATE_PREFIX } from "@/lib/yahoo/plugin-auth";

/** Plugin sign-in, step 1: send the user to Yahoo. The callback shows them a code to paste into Claude. */
export async function GET() {
  const clientId = process.env.YAHOO_CLIENT_ID;
  const redirectUri = process.env.YAHOO_REDIRECT_URI;
  if (!clientId || !redirectUri) {
    return NextResponse.json({ error: "not_configured" }, { status: 503 });
  }
  const nonce = crypto.randomUUID().replace(/-/g, "");
  (await cookies()).set(OAUTH_NONCE_COOKIE, nonce, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: OAUTH_NONCE_PATH,
    maxAge: 10 * 60,
  });
  return NextResponse.redirect(buildAuthorizeUrl({ clientId, redirectUri, state: `${PLUGIN_STATE_PREFIX}${nonce}` }));
}
