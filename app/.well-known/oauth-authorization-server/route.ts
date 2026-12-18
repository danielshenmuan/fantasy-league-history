import { authorizationServerMetadata } from "@/lib/mcp/oauth";

/** WEB-28: RFC 8414 metadata: where AI apps register, send the user to sign in, and swap codes. */
export function GET(req: Request) {
  return authorizationServerMetadata(req);
}
