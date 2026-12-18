import { cookies } from "next/headers";
import { authorize } from "@/lib/mcp/oauth";
import { OAUTH_NONCE_COOKIE, OAUTH_NONCE_PATH } from "@/lib/yahoo/oauth";

/**
 * WEB-28: the AI app sends the user here to connect. We check the app and PKCE, then send the user to Yahoo; the site's Yahoo
 * callback finishes and sends them back to the AI app. The nonce cookie ties the finish to this browser.
 */
export async function GET(req: Request) {
  const nonce = crypto.randomUUID().replace(/-/g, "");
  const { response, started } = await authorize(req, nonce);
  if (started) {
    (await cookies()).set(OAUTH_NONCE_COOKIE, nonce, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: OAUTH_NONCE_PATH,
      maxAge: 10 * 60,
    });
  }
  return response;
}
