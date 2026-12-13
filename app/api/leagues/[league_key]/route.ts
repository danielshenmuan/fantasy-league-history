import { NextResponse } from "next/server";
import { DEMO_LEAGUE_KEY, readDemoLeague } from "@/lib/demo";
import { getYahooClient } from "@/lib/yahoo/session-client";
import { buildLeagueHistory } from "@/lib/yahoo/history";

export const maxDuration = 60;

// Yahoo data is read live for the signed-in user on every request and never stored
// or cached (Yahoo Fantasy API agreement). Only the made-up demo league is on disk.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ league_key: string }> },
) {
  const { league_key } = await params;

  if (league_key === DEMO_LEAGUE_KEY) {
    const demo = await readDemoLeague();
    if (demo) return NextResponse.json(demo);
  }

  const client = await getYahooClient();
  if (!client) {
    return NextResponse.json({ error: "yahoo_not_configured" }, { status: 503 });
  }

  try {
    const history = await buildLeagueHistory(client, league_key);
    return NextResponse.json(history, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (err) {
    console.error("[api] fetch failed:", err);
    const message = err instanceof Error ? err.message : String(err);
    // Expired or revoked Yahoo session: ask the user to sign in again.
    if (/token refresh failed|Yahoo error 401/.test(message)) {
      return NextResponse.json({ error: "yahoo_not_configured" }, { status: 503 });
    }
    return NextResponse.json(
      { error: "fetch_failed", message },
      { status: 502 },
    );
  }
}
