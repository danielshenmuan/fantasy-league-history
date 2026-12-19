import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { backoffMs, parseYahooXml, stripPersonalFields } from "./client";
import {
  isIlSlot,
  leagueKeyOf,
  normaliseStatus,
  parseDraftResults,
  parseGameWeeks,
  parseHistoryLeagues,
  parseLeaguePlayers,
  parseMyLeagues,
  parseMyTeams,
  parseRoster,
  parseScoreboard,
  parseSettings,
  parseStandings,
  parseTransactions,
} from "./reader";

// Recorded-shape responses with made-up leagues, teams and players (no real Yahoo data).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const fx = (name: string) => parseYahooXml(readFileSync(path.join(import.meta.dir, "__fixtures__", name), "utf-8")) as any;

describe("client safety", () => {
  test("manager emails are stripped on arrival", () => {
    expect(JSON.stringify(fx("my-teams.xml"))).not.toContain("@example.com");
    expect(JSON.stringify(fx("roster.xml"))).not.toContain("email");
    expect(JSON.stringify(fx("league-misc.xml"))).not.toContain("tester@");
    expect(stripPersonalFields({ a: [{ email: "x", b: { emails: ["y"], c: 1 } }] })).toEqual({ a: [{ b: { c: 1 } }] });
  });

  test("backoff doubles from 2 s, caps at 20 s and honours Retry-After", () => {
    expect([0, 1, 2, 3, 4].map((a) => backoffMs(a))).toEqual([2000, 4000, 8000, 16000, 20000]);
    expect(backoffMs(0, "5")).toBe(5000);
    expect(backoffMs(0, "999")).toBe(30000);
    expect(backoffMs(1, "nonsense")).toBe(4000);
  });
});

describe("statuses", () => {
  test("known codes map; unknown codes are questionable", () => {
    expect(normaliseStatus(undefined)).toBe("OK");
    expect(normaliseStatus("O")).toBe("O");
    expect(normaliseStatus("INJ")).toBe("INJ");
    expect(normaliseStatus("Q")).toBe("Q");
    expect(normaliseStatus("GTD")).toBe("Q");
    expect(normaliseStatus("DTD")).toBe("Q");
    expect(normaliseStatus("NEWCODE")).toBe("Q");
  });
  test("IL slots", () => {
    expect(isIlSlot("IL")).toBe(true);
    expect(isIlSlot("IL+")).toBe(true);
    expect(isIlSlot("BN")).toBe(false);
    expect(isIlSlot(null)).toBe(false);
  });
});

describe("parsers", () => {
  test("my teams and leagues", () => {
    expect(parseMyTeams(fx("my-teams.xml"))).toEqual([
      { league_key: "466.l.1001", team_key: "466.l.1001.t.3", team_name: "Test Team A" },
      { league_key: "466.l.1002", team_key: "466.l.1002.t.11", team_name: "Test Team B" },
    ]);
    const leagues = parseMyLeagues(fx("my-leagues.xml"));
    expect(leagues.map((l) => [l.league_key, l.name, l.num_teams, l.scoring_type])).toEqual([
      ["466.l.1001", "Test League One", 14, "head"],
      ["466.l.1002", "Test League Two", 10, "head"],
    ]);
    expect(leagueKeyOf("466.l.1001.t.3")).toBe("466.l.1001");
  });

  test("WEB-32: every season's leagues, one per league history, newest first", () => {
    const leagues = parseHistoryLeagues(fx("my-leagues-all-seasons.xml"));
    // 428.l.300 and 454.l.500 were renewed into 466.l.1001, whose history page covers them; the office league never was.
    expect(leagues.map((l) => [l.league_key, l.name, l.season])).toEqual([
      ["466.l.1001", "Test League One", 2026],
      ["466.l.1002", "Test League Two", 2026],
      ["428.l.301", "Old Office League", 2023],
    ]);
  });

  test("settings: roster spots exclude IL slots", () => {
    const s = parseSettings(fx("settings.xml"));
    expect(s.num_teams).toBe(14);
    expect(s.roster_spots).toBe(13);
    expect(s.il_spots).toBe(3);
    expect(s.max_weekly_adds).toBe(4);
    expect(s.stat_categories.map((c) => [c.display_name, c.sort_order, c.display_only])).toEqual([
      ["FGM/A", 1, true],
      ["FG%", 1, false],
      ["TO", 0, false],
    ]);
  });

  test("roster: slots, statuses, injury notes", () => {
    const r = parseRoster(fx("roster.xml"));
    expect(r.team_key).toBe("466.l.1001.t.3");
    expect(r.players.map((p) => [p.name, p.slot, p.status, p.status_code, p.injury_note])).toEqual([
      ["Alpha Player", "PG", "OK", "", ""],
      ["Beta Player", "IL", "O", "O", "Wrist"],
      ["Gamma Player", "BN", "Q", "GTD", "Ankle"],
    ]);
    expect(r.players[0].positions).toEqual(["PG", "SG", "G", "Util"]);
    expect(r.players[0].nba_team).toBe("BOS");
    expect(r.players[0].undroppable).toBe(true);
    expect(r.players[2].has_recent_notes).toBe(true);
  });

  test("free agents: ranks, % rostered, ownership", () => {
    const [a, b] = parseLeaguePlayers(fx("free-agents.xml"));
    expect(a.ranks).toEqual({ OR: 140, S_2026: 88 });
    expect([a.percent_owned, a.percent_owned_delta, a.ownership]).toEqual([20, -1, "freeagents"]);
    expect([b.status, b.percent_owned, b.percent_owned_delta, b.ownership]).toEqual(["Q", 7, 3, "waivers"]);
  });

  test("standings, scoreboard, transactions, draft results, weeks", () => {
    const misc = fx("league-misc.xml");
    expect(parseStandings(misc)).toEqual([
      { team_key: "466.l.1001.t.3", team_name: "Test Team A", rank: 1, wins: 40, losses: 20, ties: 3, games_back: null },
      { team_key: "466.l.1001.t.4", team_name: "Test Team B", rank: 2, wins: 35, losses: 25, ties: 3, games_back: 5 },
    ]);
    const [m] = parseScoreboard(misc);
    expect(m.week).toBe(8);
    expect(m.teams[0].stats).toEqual({ 12: 512, 19: 40, 5: 0.471 });
    expect(m.teams[0].made_attempted).toEqual({ 9004003: { made: 373, attempted: 795 } });
    expect(m.teams[1].made_attempted).toEqual({});
    expect(m.teams[1].stats[5]).toBeNull();
    expect(m.winners).toEqual([
      { stat_id: 12, winner_team_key: "466.l.1001.t.3", tied: false },
      { stat_id: 19, winner_team_key: null, tied: true },
    ]);
    const [t] = parseTransactions(misc);
    expect(t.type).toBe("add/drop");
    expect(t.moves).toEqual([
      { player_key: "466.p.10", name: "Delta Player", type: "add", from_team_key: null, to_team_key: "466.l.1001.t.3" },
      { player_key: "466.p.2", name: "Beta Player", type: "drop", from_team_key: "466.l.1001.t.3", to_team_key: null },
    ]);
    expect(parseDraftResults(misc)).toEqual([
      { pick: 1, round: 1, team_key: "466.l.1001.t.4", player_key: "466.p.1" },
      { pick: 2, round: 1, team_key: "466.l.1001.t.3", player_key: "466.p.2" },
    ]);
    expect(parseGameWeeks(fx("game-weeks.xml"))).toEqual([
      { week: 1, start: "2026-10-20", end: "2026-10-26" },
      { week: 17, start: "2027-02-09", end: "2027-02-22" },
    ]);
  });
});

import { safeNext } from "./oauth";

describe("sign-in return path", () => {
  test("only same-site paths", () => {
    expect(safeNext("/health-check")).toBe("/health-check");
    expect(safeNext("/waiver")).toBe("/waiver");
    expect(safeNext("//evil.example")).toBe("");
    expect(safeNext("https://evil.example")).toBe("");
    expect(safeNext("/a?b=c")).toBe("");
    expect(safeNext(undefined)).toBe("");
  });
});
