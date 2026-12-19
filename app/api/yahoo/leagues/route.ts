import { NextResponse } from "next/server";
import { getYahooClient } from "@/lib/yahoo/session-client";
import { readHistoryLeagues } from "@/lib/yahoo/reader";
import { NO_STORE, signInRequired, yahooFailure } from "@/lib/yahoo/respond";

/** GET -> the signed-in user's NBA leagues across every season, one per league history (WEB-32). Read live, never stored. */
export async function GET() {
  const client = await getYahooClient();
  if (!client) return signInRequired();
  try {
    const leagues = await readHistoryLeagues(client);
    return NextResponse.json(
      { leagues: leagues.map((l) => ({ league_key: l.league_key, name: l.name, season: l.season })) },
      { headers: NO_STORE },
    );
  } catch (err) {
    return yahooFailure(err, "yahoo/leagues");
  }
}
