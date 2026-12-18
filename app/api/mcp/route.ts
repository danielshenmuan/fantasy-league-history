import { handleMcp } from "@/lib/mcp/server";
import { rateLimited } from "@/lib/yahoo/plugin-auth";

/** WEB-28: the hosted connector (MCP, streamable HTTP, stateless). Add this URL in ChatGPT or claude.ai; see /connect. */
export const maxDuration = 120; // the waiver analysis takes 30-40 s

export async function POST(req: Request) {
  if (rateLimited(req, 60)) return Response.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "30" } });
  return handleMcp(req);
}

/** No server-sent stream: every answer comes back on its POST. */
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
