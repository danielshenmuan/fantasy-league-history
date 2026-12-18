import { register } from "@/lib/mcp/oauth";
import { rateLimited } from "@/lib/yahoo/plugin-auth";

/** WEB-28: RFC 7591 client registration for the hosted connector. Stores nothing: the client id is sealed. */
export async function POST(req: Request) {
  if (rateLimited(req, 20)) return Response.json({ error: "rate_limited" }, { status: 429 });
  return register(req);
}
