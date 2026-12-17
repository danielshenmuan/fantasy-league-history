import { describe, expect, test } from "bun:test";
import { buildBaseline, categoryZ, fantasyRankingOf, fantasyValueOf, totalsOf } from "@/lib/engine";
import { FGM_A_ID, FTM_A_ID, madeAttempted, mapCategories, pickSeasonMvp, rankingOf, seasonTotals, type MvpPlayer, type YahooCat } from "./mvp";

const NINE: YahooCat[] = [
  { stat_id: 5, display_name: "FG%" }, { stat_id: 8, display_name: "FT%" }, { stat_id: 10, display_name: "3PTM" },
  { stat_id: 12, display_name: "PTS" }, { stat_id: 15, display_name: "REB" }, { stat_id: 16, display_name: "AST" },
  { stat_id: 17, display_name: "ST" }, { stat_id: 18, display_name: "BLK" }, { stat_id: 19, display_name: "TO" },
];

/** Season totals in Yahoo's shape: counting stats by stat_id, made/attempted as "m/a". */
function player(name: string, gp: number, pg: { pts: number; reb: number; ast: number; stl: number; blk: number; tpm: number; to: number; fgm: number; fga: number; ftm: number; fta: number }): MvpPlayer {
  const t = (x: number) => String(Math.round(x * gp));
  return {
    name, player_key: `466.p.${name}`, image_url: null,
    stats: {
      12: t(pg.pts), 15: t(pg.reb), 16: t(pg.ast), 17: t(pg.stl), 18: t(pg.blk), 10: t(pg.tpm), 19: t(pg.to),
      5: (pg.fgm / pg.fga).toFixed(3), 8: (pg.ftm / pg.fta).toFixed(3),
      [FGM_A_ID]: `${t(pg.fgm)}/${t(pg.fga)}`, [FTM_A_ID]: `${t(pg.ftm)}/${t(pg.fta)}`,
    },
  };
}

const line = { pts: 20, reb: 6, ast: 4, stl: 1, blk: 0.6, tpm: 2, to: 2, fgm: 7.5, fga: 16, ftm: 3.2, fta: 4 };
const pool: MvpPlayer[] = [
  player("Star", 70, { ...line, pts: 28, ast: 7, fgm: 10, fga: 20 }),
  player("Short season", 20, { ...line, pts: 32, reb: 9, ast: 8, fgm: 11, fga: 21 }),
  player("Starter", 75, line),
  player("Big", 72, { ...line, pts: 14, reb: 11, ast: 2, blk: 2, tpm: 0.2, fgm: 6, fga: 10, ftm: 2, fta: 3.5 }),
  player("Bench", 60, { ...line, pts: 8, reb: 3, ast: 1.5, stl: 0.5, blk: 0.3, tpm: 1, to: 0.8, fgm: 3, fga: 7, ftm: 1, fta: 1.3 }),
];

describe("madeAttempted", () => {
  test("reads Yahoo's made/attempted", () => {
    expect(madeAttempted("373/795")).toEqual({ made: 373, att: 795 });
    expect(madeAttempted("-/-")).toEqual({ made: 0, att: 0 });
    expect(madeAttempted(undefined)).toBeNull();
    expect(madeAttempted(".471")).toBeNull();
  });
});

describe("mapCategories", () => {
  test("maps Yahoo names to the nine and lists the rest", () => {
    const m = mapCategories([...NINE, { stat_id: 27, display_name: "DD" }]);
    expect(m.ids).toEqual({ "FG%": 5, "FT%": 8, "3PM": 10, PTS: 12, REB: 15, AST: 16, STL: 17, BLK: 18, TO: 19 });
    expect(m.notCounted).toEqual(["DD"]);
  });
});

describe("pickSeasonMvp (WEB-25: season-total Fantasy Ranking)", () => {
  const map = mapCategories(NINE);
  const seasons = pool.map((p, i) => ({ player_id: i, name: p.name, gp: 1, mpg: 1, averages: seasonTotals(p.stats, map).totals }));
  const b = buildBaseline(seasons, seasons.length);
  const zs = seasons.map((s) => categoryZ(s.averages, b));

  test("is the engine's Fantasy Ranking of season totals against the whole pool's totals", () => {
    const pick = pickSeasonMvp(pool, pool, NINE)!;
    // Same numbers built by hand with the engine's total-list method (rank.ts totalsOf + buildBaseline over all).
    const frs = zs.map((z) => fantasyRankingOf(z));
    const best = Math.max(...frs.map((r) => r.score));
    const i = frs.findIndex((r) => r.score === best);
    expect(pick.fantasy_ranking).toBeCloseTo(best, 10);
    expect(pick.dropped).toBe(frs[i]!.dropped);
    expect(pick.fantasy_value).toBeCloseTo(fantasyValueOf(zs[i]!), 10);
    expect(pick.player.name).toBe(pool[i]!.name);
    expect(pick.pool_size).toBe(5);
    expect(pick.shooting_missing).toEqual([]);
  });

  test("with all nine scored, rankingOf equals the engine's fantasyRankingOf", () => {
    for (const z of zs) {
      const a = rankingOf(z, Object.keys(map.ids) as never), e = fantasyRankingOf(z);
      expect(a.score).toBeCloseTo(e.score, 12);
      expect(a.dropped).toBe(e.dropped);
    }
  });

  test("picks by Fantasy Ranking, not Fantasy Value: a one-category specialist loses to an all-rounder", () => {
    // A big with three huge categories (z of 3 to 5, squashed under FR) vs a balanced player, in a league of 27.
    const big = player("Blocker", 70, { pts: 12, reb: 16, ast: 1.5, stl: 0.8, blk: 9, tpm: 0.3, to: 1.2, fgm: 5.5, fga: 8.5, ftm: 2.2, fta: 3 });
    const even = player("All-rounder", 70, { pts: 19, reb: 6.5, ast: 4.5, stl: 1.3, blk: 0.8, tpm: 2.2, to: 1.8, fgm: 7, fga: 14.5, ftm: 3, fta: 3.6 });
    const filler = Array.from({ length: 20 }, (_, k) =>
      player(`Filler ${k}`, 65, { ...line, pts: 12 + (k % 5), reb: 4 + (k % 4), ast: 2 + (k % 3), blk: 0.4 + 0.1 * (k % 3), stl: 0.7 + 0.1 * (k % 4), tpm: 1 + 0.3 * (k % 3), to: 1.3, fgm: 4.5 + 0.2 * (k % 4), fga: 10, ftm: 1.8, fta: 2.3 + 0.1 * (k % 3) }));
    const lg = [...pool, ...filler, big, even];
    const m = mapCategories(NINE);
    const ss = lg.map((p, i) => ({ player_id: i, name: p.name, gp: 1, mpg: 1, averages: seasonTotals(p.stats, m).totals }));
    const bb = buildBaseline(ss, ss.length);
    const z = (k: number) => categoryZ(ss[k]!.averages, bb);
    const [bi, ei] = [lg.length - 2, lg.length - 1];
    // The setup must really split the two methods.
    expect(fantasyValueOf(z(bi))).toBeGreaterThan(fantasyValueOf(z(ei)));
    expect(fantasyRankingOf(z(ei)).score).toBeGreaterThan(fantasyRankingOf(z(bi)).score);
    expect(pickSeasonMvp([big, even], lg, NINE)!.player.name).toBe("All-rounder");
  });

  test("season totals equal the engine's totalsOf (per-game line x games)", () => {
    const t = seasonTotals(player("X", 10, { ...line, pts: 20.5 }).stats, mapCategories(NINE)).totals;
    const e = totalsOf({ gp: 10, mpg: 30, averages: { pts: 20.5, reb: 6, ast: 4, stl: 1, blk: 0.6, fg3m: 2, turnovers: 2, fgm: 7.5, fga: 16, ftm: 3.2, fta: 4, fg_pct: 7.5 / 16, ft_pct: 0.8 } });
    for (const k of ["pts", "reb", "ast", "stl", "blk", "fg3m", "turnovers", "fgm", "fga", "ftm", "fta"] as const) expect(t[k]).toBeCloseTo(e[k]!, 6);
  });

  test("cumulative, not per game: 70 strong games beat 20 better ones", () => {
    const pick = pickSeasonMvp([pool[0]!, pool[1]!], pool, NINE)!;
    expect(pick.player.name).toBe("Star");
  });

  test("only roster players can be MVP", () => {
    expect(pickSeasonMvp([pool[4]!], pool, NINE)!.player.name).toBe("Bench");
  });

  test("no league pool: the roster is the yardstick", () => {
    expect(pickSeasonMvp(pool.slice(2), [], NINE)!.pool_size).toBe(3);
  });

  test("a scored percentage without Yahoo made/attempted is flagged, not guessed", () => {
    const noFt = pool.map((p) => ({ ...p, stats: { ...p.stats, [FTM_A_ID]: undefined } }));
    expect(pickSeasonMvp(noFt, noFt, NINE)!.shooting_missing).toEqual(["FT%"]);
  });

  test("a category the league does not score adds nothing", () => {
    const eight = NINE.filter((c) => c.display_name !== "TO");
    const pick = pickSeasonMvp(pool, pool, eight)!;
    const map = mapCategories(eight);
    expect(seasonTotals(pool[0]!.stats, map).totals.turnovers).toBe(0);
    expect(pick.not_counted).toEqual([]);
    // An unscored category is never the one Minus 1 drops.
    expect(pick.dropped).not.toBe("TO");
  });

  test("no named roster player: no MVP", () => {
    expect(pickSeasonMvp([{ ...pool[0]!, name: "" }], pool, NINE)).toBeNull();
  });
});

describe("seasonTotals shooting sources", () => {
  test("falls back to Yahoo's separate made and attempted stats (FGM 4 / FGA 3, FTM 7 / FTA 6)", () => {
    const t = seasonTotals({ 12: "100", 4: "40", 3: "90", 7: "20", 6: "25" }, mapCategories(NINE)).totals;
    expect([t.fgm, t.fga, t.ftm, t.fta]).toEqual([40, 90, 20, 25]);
  });
});
