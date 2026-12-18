import { protectedResourceMetadata } from "@/lib/mcp/oauth";

/** WEB-28: RFC 9728 metadata for the hosted connector at /api/mcp. */
export function GET(req: Request) {
  return protectedResourceMetadata(req);
}
