import { NextResponse } from "next/server";
import { badRequest, cleanToken, NO_STORE, rateLimited, swapWithYahoo } from "@/lib/yahoo/plugin-auth";

/** Plugin sign-in, step 3: POST { code } -> { access_token, refresh_token, expires_in }. Stores nothing. */
export async function POST(req: Request) {
  if (rateLimited(req)) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });
  const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
  const code = cleanToken(body?.code);
  if (!code) return badRequest("Send JSON { \"code\": \"...\" }.");
  return swapWithYahoo({ code });
}
