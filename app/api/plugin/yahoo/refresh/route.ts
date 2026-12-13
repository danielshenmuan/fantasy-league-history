import { NextResponse } from "next/server";
import { badRequest, cleanToken, NO_STORE, rateLimited, swapWithYahoo } from "@/lib/yahoo/plugin-auth";

/** POST { refresh_token } -> { access_token, refresh_token, expires_in }; 401 when Yahoo revoked it. Stores nothing. */
export async function POST(req: Request) {
  if (rateLimited(req, 60)) return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: NO_STORE });
  const body = (await req.json().catch(() => null)) as { refresh_token?: unknown } | null;
  const refresh_token = cleanToken(body?.refresh_token);
  if (!refresh_token) return badRequest("Send JSON { \"refresh_token\": \"...\" }.");
  return swapWithYahoo({ refresh_token });
}
