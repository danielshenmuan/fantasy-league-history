import { describe, expect, mock, test } from "bun:test";
import type { Snapshot } from "@/lib/engine";

// health.ts is server-only in the app; the marker module has nothing to test here.
mock.module("server-only", () => ({}));
const { runHealthCheck, validate } = await import("./health");

/** A synthetic league of 240 players with varied lines, so every category has a spread (no real data needed). */
function snapshot(): Snapshot {
  const players = Array.from({ length: 240 }, (_, i) => {
    const r = (k: number) => ((i * 37 + k * 101) % 97) / 97; // 0..1, different per stat
    const fga = 4 + 14 * r(1), fta = 1 + 7 * r(2), fg3a = 1 + 8 * r(3);
    const fgPct = 0.4 + 0.18 * r(4), ftPct = 0.6 + 0.3 * r(5), fg3Pct = 0.3 + 0.12 * r(6);
    const fg3m = fg3a * fg3Pct, fgm = fga * fgPct, ftm = fta * ftPct;
    const reb = 2 + 10 * r(7);
    return {
      id: 1000 + i,
      name: `Player ${i + 1}`,
      seasons: [{
        season: "2025-26", gp: 70, mpg: 18 + 18 * r(8),
        averages: {
          pts: 2 * fgm + fg3m + ftm, reb, ast: 1 + 8 * r(9), stl: 0.3 + 1.5 * r(10), blk: 0.1 + 2 * r(11), fg3m,
          fg_pct: fgPct, ft_pct: ftPct, turnovers: 0.5 + 3 * r(12), fga, fta,
          oreb: reb * 0.25, dreb: reb * 0.75, pf: 1 + 3 * r(13), fg3a, dd_rate: Math.min(0.8, reb / 20), td_rate: 0.01,
        },
      }],
    };
  });
  return { version: 1, generated_at: "2026-11-14T00:00:00Z", reference_season: "2025-26", players } as unknown as Snapshot;
}

const snap = snapshot();
const players = Array.from({ length: 10 }, (_, i) => ({ name: `Player ${i * 7 + 3}` }));
const base = { teams: 12, rosterSpots: 12, players };
const keys = (r: ReturnType<typeof runHealthCheck>) => (r.ok ? r.categories.map((c) => c.key).sort() : r);

describe("Health Check uses the league's own categories (issue #33)", () => {
  test("without categories it scores the standard nine, as before", () => {
    expect(keys(runHealthCheck(base, snap, "2026-11-14"))).toEqual(["3PM", "AST", "BLK", "FG%", "FT%", "PTS", "REB", "STL", "TO"]);
  });

  test("Yahoo's names for the standard nine give the same report as no categories", () => {
    const yahooNine = ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO"];
    const a = runHealthCheck({ ...base, format: "h2h_each_category", categories: yahooNine }, snap, "2026-11-14");
    const b = runHealthCheck(base, snap, "2026-11-14");
    expect(a).toEqual(b);
  });

  test("an 11-category league with FGM, OREB and A/T and no turnovers shows those 11", () => {
    const cats = ["FGM", "FG%", "FT%", "3PTM", "PTS", "OREB", "REB", "AST", "ST", "BLK", "A/T"];
    const r = runHealthCheck({ ...base, format: "h2h_each_category", categories: cats }, snap, "2026-11-14");
    expect(keys(r)).toEqual(["3PM", "A/T", "AST", "BLK", "FG%", "FGM", "FT%", "OREB", "PTS", "REB", "STL"]);
    if (!r.ok) throw new Error("expected a report");
    expect(r.league).toBe("12 teams · 11 categories · 12 roster spots");
    expect(r.categories.find((c) => c.key === "A/T")?.label).toBe("Assist-to-turnover ratio");
    expect(r.assumptions[0]).toContain("This league scores FGM, FG%, FT%, 3PM, PTS, OREB, REB, AST, STL, BLK, A/T");
    // Sorted strongest first, every percentile a whole number from 0 to 100.
    const p = r.categories.map((c) => c.percentile);
    expect([...p].sort((x, y) => y - x)).toEqual(p);
    expect(p.every((x) => Number.isInteger(x) && x >= 0 && x <= 100)).toBe(true);
  });

  test("a league with minutes and fouls marks fouls as fewer is better", () => {
    const cats = ["MIN", "FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK", "TO", "PF"];
    const r = runHealthCheck({ ...base, format: "h2h_each_category", categories: cats }, snap, "2026-11-14");
    expect(keys(r)).toEqual(["3PM", "AST", "BLK", "FG%", "FT%", "MIN", "PF", "PTS", "REB", "STL", "TO"]);
    if (!r.ok) throw new Error("expected a report");
    expect(r.categories.find((c) => c.key === "PF")?.hint).toBe("fewer is better");
  });

  test("an 8-category roto league shows its 8 and says percentiles are not standings", () => {
    const cats = ["FG%", "FT%", "3PTM", "PTS", "REB", "AST", "ST", "BLK"];
    const r = runHealthCheck({ ...base, format: "roto", categories: cats }, snap, "2026-11-14");
    expect(keys(r)).toEqual(["3PM", "AST", "BLK", "FG%", "FT%", "PTS", "REB", "STL"]);
    if (!r.ok) throw new Error("expected a report");
    expect(r.assumptions.at(-1)).toContain("rotisserie");
  });

  test("a points league says it can't be scored instead of showing nine categories", () => {
    const r = runHealthCheck({ ...base, format: "points" }, snap, "2026-11-14");
    expect(r.ok).toBe(false);
    expect("error" in r && r.error).toContain("points league");
  });

  test("an unknown Yahoo scoring type says so", () => {
    const r = runHealthCheck({ ...base, format: "unknown", categories: ["PTS", "REB"] }, snap, "2026-11-14");
    expect("error" in r && r.error).toContain("doesn't know yet");
  });

  test("a category the engine can't measure is named, with no numbers", () => {
    const r = runHealthCheck({ ...base, format: "h2h_each_category", categories: ["PTS", "REB", "Technical Fouls"] }, snap, "2026-11-14");
    expect(r.ok).toBe(false);
    expect("error" in r && r.error).toContain("Technical Fouls");
  });
});

describe("validate", () => {
  const body = { teams: 12, rosterSpots: 12, players: [{ name: "Player 1" }] };
  test("keeps the league's format and categories", () => {
    expect(validate({ ...body, format: "roto", categories: [" PTS ", "REB"] })).toEqual({ ...body, players: [{ name: "Player 1", il: false }], format: "roto", categories: ["PTS", "REB"] });
  });
  test("refuses a made-up format and a bad category list", () => {
    expect(validate({ ...body, format: "anything" })).toBe("Unknown league format.");
    expect(typeof validate({ ...body, categories: "PTS" })).toBe("string");
    expect(typeof validate({ ...body, categories: Array(26).fill("PTS") })).toBe("string");
    expect(typeof validate({ ...body, categories: ["x".repeat(41)] })).toBe("string");
  });
});

describe("the league scoring /api/yahoo/team sends (issue #33)", () => {
  // Parsed /league/{key}/settings in Yahoo's shape, made up: a display-only stat, a disabled one and nine scored.
  const stat = (id: number, name: string, extra: Record<string, string> = {}) => ({ stat_id: String(id), display_name: name, ...extra });
  const settings = (scoring_type: string) => ({
    fantasy_content: {
      league: {
        num_teams: "12",
        scoring_type,
        settings: {
          roster_positions: { roster_position: [{ position: "PG", count: "1" }, { position: "BN", count: "3" }] },
          stat_categories: { stats: { stat: [
            stat(9004003, "FGM/A", { is_only_display_stat: "1" }), stat(9, "FGM"), stat(5, "FG%"), stat(8, "FT%"), stat(10, "3PTM"),
            stat(12, "PTS"), stat(13, "OREB"), stat(15, "REB"), stat(16, "AST"), stat(17, "ST"), stat(18, "BLK"), stat(23, "A/T"),
            stat(19, "TO", { enabled: "0" }),
          ] } },
        },
      },
    },
  });

  test("a category league sends its scored categories, without display-only or disabled ones", async () => {
    const { linkedLeague } = await import("@/lib/engine/yahoo/map");
    const l = linkedLeague(settings("head"), []).league;
    expect(l.format).toBe("h2h_each_category");
    expect(l.categories).toEqual(["FGM", "FG%", "FT%", "3PTM", "PTS", "OREB", "REB", "AST", "ST", "BLK", "A/T"]);
    // And the Health Check scores exactly those.
    const r = runHealthCheck({ ...base, format: l.format, categories: l.categories }, snap, "2026-11-14");
    expect(r.ok && r.categories.length).toBe(11);
  });

  test("a scoring type the engine doesn't know has no format, which the route sends as unknown", async () => {
    const { linkedLeague } = await import("@/lib/engine/yahoo/map");
    expect(linkedLeague(settings("something-new"), []).league.format).toBeUndefined();
  });
});
