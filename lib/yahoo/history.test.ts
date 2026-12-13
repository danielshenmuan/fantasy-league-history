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
