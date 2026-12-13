import { NextResponse } from "next/server";

/** Yahoo reads are per user and never cached (Yahoo Fantasy API agreement). */
export const NO_STORE = { "Cache-Control": "private, no-store" } as const;

export function signInRequired() {
  return NextResponse.json({ error: "sign_in_required" }, { status: 401, headers: NO_STORE });
}

/** Map a failed Yahoo read to a response: expired session -> sign in again, else 502. */
export function yahooFailure(err: unknown, where: string) {
  const message = err instanceof Error ? err.message : String(err);
  if (/token refresh failed|Yahoo error 401/.test(message)) return signInRequired();
  if (/^Bad (league|team) key/.test(message)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  }
  console.error(`[${where}] Yahoo read failed:`, message.slice(0, 200));
  return NextResponse.json({ error: "yahoo_failed" }, { status: 502, headers: NO_STORE });
}
