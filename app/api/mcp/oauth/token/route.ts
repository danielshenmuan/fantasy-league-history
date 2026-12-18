import { token } from "@/lib/mcp/oauth";
import { rateLimited } from "@/lib/yahoo/plugin-auth";

/** WEB-28: code and refresh-token exchange for the hosted connector. Stores and logs nothing. */
export async function POST(req: Request) {
  if (rateLimited(req, 60)) return Response.json({ error: "rate_limited" }, { status: 429 });
  return token(req);
}
