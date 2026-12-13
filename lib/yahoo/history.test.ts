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

import { linkByTeamName } from "./history";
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
    expect(s22.standings.map((r) => r.manager_guid)).toEqual(["n.ben", "t.a.t.2", "t.a.t.3", "t.a.t.4"]);
    expect(s22.champion_guid).toBe("n.ben");
    expect(s22.last_place_guid).toBe("t.a.t.4");
  });
});
