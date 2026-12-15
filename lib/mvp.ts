import { buildBaseline, categoryZ, fantasyValueOf, type Category, type PlayerSeason, type SeasonAverages } from "@/lib/engine";

/**
 * Season MVP (WEB-23): the roster player with the highest CUMULATIVE Fantasy Value over a season.
 *
 * Cumulative = the engine's Fantasy Value of the player's season totals, the same method as the engine's "total"
 * ranking lists (lib/engine/rank.ts): category z-scores against a yardstick built from every player in the pool's
 * season totals (buildBaseline over the whole pool), then the fixed FV_WEIGHTS. All numbers are Yahoo's own season
 * stats for that league; nothing is estimated. The pool is every player rostered in the league (Yahoo status=T).
 *
 * Only the nine standard categories count (the engine's Fantasy Value). A category the league does not score has no
 * Yahoo numbers, so it adds 0 for everyone; categories outside the nine are reported in `not_counted`.
 */

/** Yahoo's display-only made/attempted stats ("373/795"). */
export const FGM_A_ID = 9004003;
export const FTM_A_ID = 9007006;
/** Yahoo's separate made and attempted stats (leagues that score them), used when the pair above is absent. */
const FGA_ID = 3, FGM_ID = 4, FTA_ID = 6, FTM_ID = 7;

export type YahooCat = { stat_id: number; display_name: string };

/** Yahoo display names of the nine categories (leagues spell steals "ST" and threes "3PTM"). */
const NAMES: Record<Exclude<Category, "FG%" | "FT%">, string[]> = {
  PTS: ["PTS", "POINTS"],
  REB: ["REB", "TREB", "REBOUNDS", "TOTAL REBOUNDS"],
  AST: ["AST", "ASSISTS"],
  STL: ["ST", "STL", "STEALS"],
  BLK: ["BLK", "BLOCKS"],
  "3PM": ["3PTM", "3PM", "3-POINTERS MADE", "3-PT MADE"],
  TO: ["TO", "TOV", "TURNOVERS"],
};
const PCT_NAMES: Record<"FG%" | "FT%", string> = { "FG%": "FG%", "FT%": "FT%" };

/** Raw Yahoo stat values by stat_id, as strings or numbers ("-" when there is none). */
export type RawStats = Record<number, string | number | undefined>;

export type MvpPlayer = { name: string; player_key: string; image_url: string | null; stats: RawStats };

function num(v: unknown): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
}

/** "373/795" -> { made: 373, att: 795 }; "-" or "-/-" -> 0/0; null when the stat is absent. */
export function madeAttempted(v: string | number | undefined): { made: number; att: number } | null {
  if (v === undefined || v === null) return null;
  const m = String(v).match(/^\s*(-|\d+)\s*\/\s*(-|\d+)\s*$/);
  if (!m) return null;
  return { made: m[1] === "-" ? 0 : Number(m[1]), att: m[2] === "-" ? 0 : Number(m[2]) };
}

export type Mapping = {
  ids: Partial<Record<Category, number>>;
  /** Scored categories outside the nine (not in Fantasy Value). */
  notCounted: string[];
};

/** Which Yahoo stat_id carries each of the nine categories in this league. */
export function mapCategories(cats: YahooCat[]): Mapping {
  const ids: Partial<Record<Category, number>> = {};
  const notCounted: string[] = [];
  for (const c of cats) {
    const n = c.display_name.trim().toUpperCase();
    const hit =
      (Object.entries(NAMES) as [Category, string[]][]).find(([, names]) => names.includes(n))?.[0] ??
      (Object.entries(PCT_NAMES) as [Category, string][]).find(([, name]) => name === n)?.[0];
    if (hit && ids[hit] === undefined) ids[hit] = c.stat_id;
    else if (!hit) notCounted.push(c.display_name);
  }
  return { ids, notCounted };
}

/**
 * A player's season totals in the engine's shape. Counting stats are Yahoo's season totals; FG%/FT% come from Yahoo's
 * made/attempted totals (the FGM/A pair, else separate FGM and FGA stats). `shootingMissing` lists a scored percentage whose made/attempted Yahoo did not send.
 */
export function seasonTotals(stats: RawStats, map: Mapping): { totals: SeasonAverages; shootingMissing: ("FG%" | "FT%")[] } {
  const get = (c: Category) => (map.ids[c] !== undefined ? num(stats[map.ids[c]!]) : 0);
  const shots = (pair: number, madeId: number, attId: number) =>
    madeAttempted(stats[pair]) ??
    (stats[madeId] !== undefined && stats[attId] !== undefined ? { made: num(stats[madeId]), att: num(stats[attId]) } : null);
  const fg = map.ids["FG%"] !== undefined ? shots(FGM_A_ID, FGM_ID, FGA_ID) : { made: 0, att: 0 };
  const ft = map.ids["FT%"] !== undefined ? shots(FTM_A_ID, FTM_ID, FTA_ID) : { made: 0, att: 0 };
  const missing: ("FG%" | "FT%")[] = [];
  if (!fg) missing.push("FG%");
  if (!ft) missing.push("FT%");
  const f = fg ?? { made: 0, att: 0 }, t = ft ?? { made: 0, att: 0 };
  return {
    totals: {
      pts: get("PTS"), reb: get("REB"), ast: get("AST"), stl: get("STL"), blk: get("BLK"), fg3m: get("3PM"),
      turnovers: get("TO"),
      fgm: f.made, fga: f.att, fg_pct: f.att > 0 ? f.made / f.att : 0,
      ftm: t.made, fta: t.att, ft_pct: t.att > 0 ? t.made / t.att : 0,
    },
    shootingMissing: missing,
  };
}

export type MvpPick = {
  player: MvpPlayer;
  /** Cumulative Fantasy Value, unrounded. */
  fantasy_value: number;
  /** Scored percentages left at 0 because Yahoo sent no made/attempted for some player. */
  shooting_missing: ("FG%" | "FT%")[];
  not_counted: string[];
  /** Number of players in the yardstick. */
  pool_size: number;
};

/**
 * The team player with the highest cumulative Fantasy Value. `pool` is every rostered player in the league that season
 * (the yardstick); when it is empty the team's own players are the yardstick.
 */
export function pickSeasonMvp(team: MvpPlayer[], pool: MvpPlayer[], cats: YahooCat[]): MvpPick | null {
  const map = mapCategories(cats);
  const named = team.filter((p) => p.name);
  if (named.length === 0) return null;
  const base = pool.length > 0 ? pool : named;
  const missing = new Set<"FG%" | "FT%">();
  const asSeason = (p: MvpPlayer, i: number): PlayerSeason => {
    const { totals, shootingMissing } = seasonTotals(p.stats, map);
    shootingMissing.forEach((m) => missing.add(m));
    // gp/mpg only order buildBaseline's pool cut, and the whole pool is used, so they do not change the numbers.
    return { player_id: i, name: p.name, gp: 1, mpg: 1, averages: totals };
  };
  const baseline = buildBaseline(base.map(asSeason), base.length);
  let best: MvpPick | null = null;
  for (const p of named) {
    const fv = fantasyValueOf(categoryZ(seasonTotals(p.stats, map).totals, baseline));
    if (!best || fv > best.fantasy_value) {
      best = { player: p, fantasy_value: fv, shooting_missing: [], not_counted: map.notCounted, pool_size: base.length };
    }
  }
  if (best) best.shooting_missing = [...missing].sort();
  return best;
}
