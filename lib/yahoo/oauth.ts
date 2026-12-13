export const OAUTH_NONCE_COOKIE = "yh_oauth_nonce";
export const OAUTH_NONCE_PATH = "/api/auth/yahoo";

/** Only same-site paths like "/health-check" may be a return target after sign-in. */
export function safeNext(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return /^\/(?!\/)[\w\-/]*$/.test(s) ? s : "";
}
