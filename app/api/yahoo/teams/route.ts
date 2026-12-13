import { NextResponse } from "next/server";
import { getYahooClient } from "@/lib/yahoo/session-client";
import { readMyTeams } from "@/lib/yahoo/reader";
import { NO_STORE, signInRequired, yahooFailure } from "@/lib/yahoo/respond";

/** GET -> the signed-in user's NBA teams this season: [{ league_key, league_name, team_key, team_name, num_teams }]. */
export async function GET() {
  const client = await getYahooClient();
  if (!client) return signInRequired();
  try {
    const teams = await readMyTeams(client);
    return NextResponse.json({ teams }, { headers: NO_STORE });
  } catch (err) {
    return yahooFailure(err, "yahoo/teams");
  }
}
