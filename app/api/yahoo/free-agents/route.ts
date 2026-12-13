import { NextResponse } from "next/server";
import { getYahooClient } from "@/lib/yahoo/session-client";
import { RANK_WINDOWS, readFreeAgents, type RankWindow } from "@/lib/yahoo/reader";
import { NO_STORE, signInRequired, yahooFailure } from "@/lib/yahoo/respond";

/**
 * GET ?league_key=&window=lastweek|lastmonth|season -> the 25 best available players
 * (free agents and waivers) in the user's league by Yahoo's actual rank over the window.
 * Only names, status, ranks and % rostered: no stat lines (no full-league stat dumps).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const leagueKey = url.searchParams.get("league_key") ?? "";
  const w = url.searchParams.get("window") ?? "lastweek";
  const window: RankWindow = (RANK_WINDOWS as string[]).includes(w) ? (w as RankWindow) : "lastweek";
  const client = await getYahooClient();
  if (!client) return signInRequired();
  try {
    const players = await readFreeAgents(client, leagueKey, window, 25);
    return NextResponse.json(
      {
        window,
        players: players.map((p, i) => ({
          order: i + 1,
          player_key: p.player_key,
          name: p.name,
          nba_team: p.nba_team,
          positions: p.positions.filter((x) => !["Util", "G", "F"].includes(x)),
          status: p.status_code,
          injury_note: p.injury_note,
          percent_owned: p.percent_owned,
          percent_owned_delta: p.percent_owned_delta,
          on_waivers: p.ownership === "waivers",
        })),
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return yahooFailure(err, "yahoo/free-agents");
  }
}
