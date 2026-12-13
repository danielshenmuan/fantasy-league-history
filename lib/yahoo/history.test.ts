import { describe, expect, test } from "bun:test";
import { dedupeSeasonKeys, isRealGuid, managerKeyOf, parseTeam } from "./history";

const team = (key: string, guid: string, nickname: string, rank: number) => ({
  team_key: key,
  name: `Team ${key}`,
  managers: { manager: { manager_id: key.split(".t.")[1], nickname, guid } },
  team_standings: { rank, outcome_totals: { wins: 10, losses: 5, ties: 0 } },
});

describe("manager identity when Yahoo hides guids", () => {
  test("hidden guids are not real", () => {
    expect(isRealGuid("--hidden--")).toBe(false);
    expect(isRealGuid("")).toBe(false);
    expect(isRealGuid("ABCDEF123")).toBe(true);
  });

  test("real guid wins; else nickname; else team key", () => {
    expect(managerKeyOf({ guid: "ABC", nickname: "x" }, "478.l.1.t.1")).toBe("ABC");
    const a = managerKeyOf({ guid: "--hidden--", nickname: "Daniel" }, "478.l.1.t.6");
    expect(a.startsWith("n.")).toBe(true);
    expect(a).toMatch(/^[\w.-]+$/);
    // the same nickname in another season links to the same manager
    expect(managerKeyOf({ guid: "--hidden--", nickname: "Daniel" }, "466.l.9.t.2")).toBe(a);
    expect(managerKeyOf({ guid: "--hidden--", nickname: "--hidden--" }, "478.l.1.t.6")).toBe("t.478.l.1.t.6");
  });

  test("a season of hidden guids keeps every team separate", () => {
    const rows = dedupeSeasonKeys(
      [team("478.l.1.t.1", "--hidden--", "Ann", 1), team("478.l.1.t.2", "--hidden--", "Bo", 2), team("478.l.1.t.3", "--hidden--", "Cy", 3)].map(parseTeam),
    );
    expect(new Set(rows.map((r) => r.manager_guid)).size).toBe(3);
  });

  test("duplicate nicknames in one season fall back to team keys", () => {
    const rows = dedupeSeasonKeys([team("478.l.1.t.1", "--hidden--", "Sam", 1), team("478.l.1.t.2", "--hidden--", "Sam", 2)].map(parseTeam));
    expect(rows.map((r) => r.manager_guid)).toEqual(["t.478.l.1.t.1", "t.478.l.1.t.2"]);
  });
});

import { linkByTeamName, setSeasonHonours } from "./history";
import type { Season, TeamSeason } from "../types";

const row = (key: string, guid: string, name: string, rank: number): TeamSeason => ({
  manager_guid: guid, team_key: key, team_name: name, final_rank: rank, wins: 1, losses: 1, ties: 0,
  points_for: 0, points_against: 0, playoff_seed: null, playoff_result: rank === 1 ? "champion" : "none",
});
const season = (year: number, standings: TeamSeason[]): Season => ({
  year, league_key: `x.l.${year}`, standings, champion_guid: null, regular_season_winner_guid: null, last_place_guid: null,
});

describe("linking seasons with hidden nicknames by team name", () => {
  test("hidden season borrows keys from the next season by exact, unique team name", () => {
    const s22 = season(2022, [row("a.t.1", "t.a.t.1", "BENJAMIN", 1), row("a.t.2", "t.a.t.2", "Dup", 2), row("a.t.3", "t.a.t.3", "Dup", 3), row("a.t.4", "t.a.t.4", "Gone", 4)]);
    const s23 = season(2023, [row("b.t.1", "n.ben", "BENJAMIN", 2), row("b.t.2", "n.d1", "Dup", 1), row("b.t.3", "n.x", "Other", 3)]);
    linkByTeamName([s22, s23]);
    [s22, s23].forEach(setSeasonHonours);
    expect(s22.standings.map((r) => r.manager_guid)).toEqual(["n.ben", "t.a.t.2", "t.a.t.3", "t.a.t.4"]);
    expect(s22.champion_guid).toBe("n.ben");
    expect(s22.last_place_guid).toBe("t.a.t.4");
  });
});

import { addMatchups, buildLeaderboard, parseLeagueMeta, playoffResult } from "./history";

describe("finished seasons, playoffs and head-to-head", () => {
  test("league meta reads is_finished, weeks and playoff teams", () => {
    const m = parseLeagueMeta({ name: "L", season: 2026, num_teams: 14, is_finished: 0, start_week: 1, end_week: 23, settings: { num_playoff_teams: 6, uses_playoff: 1 } });
    expect([m.is_finished, m.start_week, m.end_week, m.num_playoff_teams]).toEqual([false, 1, 23, 6]);
    expect(parseLeagueMeta({ is_finished: 1 }).is_finished).toBe(true);
  });

  test("playoff results use the league's playoff team count; unfinished = none", () => {
    expect(playoffResult(1, 3, false, 6)).toBe("none");
    expect(playoffResult(1, 3, true, 6)).toBe("champion");
    expect(playoffResult(2, 1, true, 6)).toBe("runner_up");
    expect(playoffResult(3, 5, true, 6)).toBe("semifinal");
    expect(playoffResult(5, 4, true, 6)).toBe("quarterfinal");
    expect(playoffResult(5, 7, true, 6)).toBe("none");
    expect(playoffResult(5, 5, true, 4)).toBe("none");
  });

  test("only completed, non-consolation matchups count; ties need is_tied", () => {
    const m = (status: string, winner: string | null, extra: Record<string, unknown> = {}) => ({
      status, ...(winner ? { winner_team_key: winner } : {}), ...extra,
      teams: { team: [{ team_key: "k.t.1" }, { team_key: "k.t.2" }] },
    });
    const league = { scoreboard: { matchups: { matchup: [
      m("postevent", "k.t.1"), m("postevent", "k.t.2"), m("postevent", null, { is_tied: 1 }),
      m("midevent", null), m("preevent", null), m("postevent", "k.t.1", { is_consolation: 1 }),
    ] } } };
    const h2h = {};
    addMatchups(league, { "k.t.1": "A", "k.t.2": "B" }, h2h);
    expect(h2h).toEqual({ A: { B: { wins: 1, losses: 1, ties: 1 } }, B: { A: { wins: 1, losses: 1, ties: 1 } } });
  });

  test("the leaderboard ignores the season in progress", () => {
    const done = season(2025, [row("a.t.1", "X", "T", 3), row("a.t.2", "Y", "U", 1)]);
    const live = { ...season(2026, [row("b.t.1", "X", "T", 1), row("b.t.2", "Y", "U", 2)]), finished: false };
    const mgr = (g: string) => ({ manager_guid: g, display_name: g, historical_names: [g], first_season: 2025, last_season: 2026 });
    const [x] = buildLeaderboard([mgr("X")], [done, live]);
    expect([x.seasons_played, x.avg_finish, x.best_finish, x.championships]).toEqual([1, 3, 3, 0]);
  });
});

describe("linking hidden managers by logo and across a skipped season", () => {
  const withLogo = (r: TeamSeason, logo: string | null): TeamSeason => ({ ...r, team_logo: logo });
  test("a custom logo links a renamed team; stock logos never link", () => {
    const s22 = season(2022, [
      withLogo(row("a.t.1", "t.a.t.1", "Team One", 1), "https://yahoofantasysports-res.cloudinary.com/x/abc.jpg"),
      withLogo(row("a.t.2", "t.a.t.2", "Old name", 2), "https://s.yimg.com/cv/apiv2/default/nba/nba_1.png"),
    ]);
    const s23 = season(2023, [
      withLogo(row("b.t.1", "n.one", "Team One Renamed", 1), "https://yahoofantasysports-res.cloudinary.com/x/abc.jpg"),
      withLogo(row("b.t.2", "n.other", "New name", 2), "https://s.yimg.com/cv/apiv2/default/nba/nba_1.png"),
    ]);
    linkByTeamName([s22, s23]);
    expect(s22.standings.map((r) => r.manager_guid)).toEqual(["n.one", "t.a.t.2"]);
  });

  test("a manager who sat out a season still links by exact team name", () => {
    const s22 = season(2022, [row("a.t.1", "t.a.t.1", "Same Name", 1)]);
    const s23 = season(2023, [row("b.t.1", "n.x", "Someone", 1)]);
    const s24 = season(2024, [row("c.t.1", "n.same", "Same Name", 1), row("c.t.2", "n.x", "Someone", 2)]);
    linkByTeamName([s22, s23, s24]);
    expect(s22.standings[0].manager_guid).toBe("n.same");
  });
});
