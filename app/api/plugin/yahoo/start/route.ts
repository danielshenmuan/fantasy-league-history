import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { buildAuthorizeUrl } from "@/lib/yahoo/client";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH } from "@/lib/yahoo/oauth";
import { cleanHandoff, pluginState } from "@/lib/yahoo/plugin-auth";

/**
 * Plugin sign-in, step 1: send the user to Yahoo. The callback shows them a code to paste into Claude, and (WEB-16) with
 * `?port=&n=` from the plugin, hands it back to the plugin on 127.0.0.1 by itself.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const handoff = cleanHandoff(q.get("port"), q.get("n"));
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
  return NextResponse.redirect(buildAuthorizeUrl({ clientId, redirectUri, state: pluginState(nonce, handoff) }));
}
