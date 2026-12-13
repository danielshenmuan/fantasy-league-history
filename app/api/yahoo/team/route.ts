import { NextResponse } from "next/server";
import { getYahooClient } from "@/lib/yahoo/session-client";
import { isIlSlot, leagueKeyOf, readRoster, readSettings } from "@/lib/yahoo/reader";
import { NO_STORE, signInRequired, yahooFailure } from "@/lib/yahoo/respond";

export const maxDuration = 30;

/**
 * GET ?team_key= -> what the Health Check needs from one of the user's teams:
 * league size, roster spots (without IL) and today's roster with IL slots and status.
 */
export async function GET(req: Request) {
  const teamKey = new URL(req.url).searchParams.get("team_key") ?? "";
  const client = await getYahooClient();
  if (!client) return signInRequired();
  try {
    const [settings, roster] = await Promise.all([readSettings(client, leagueKeyOf(teamKey)), readRoster(client, teamKey)]);
    return NextResponse.json(
      {
        league_name: settings.name,
        scoring_type: settings.scoring_type,
        teams: settings.num_teams,
        roster_spots: settings.roster_spots,
        team_name: roster.team_name,
        players: roster.players.map((p) => ({
          name: p.name,
          il: isIlSlot(p.slot),
          slot: p.slot,
          status: p.status_code,
          injury_note: p.injury_note,
        })),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return yahooFailure(err, "yahoo/team");
  }
}
