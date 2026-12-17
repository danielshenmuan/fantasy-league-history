import {
  buildBaseline, categoryZ, contributions, fantasyValueOf, minusOne, squashZ,
  type Category, type PlayerSeason, type SeasonAverages,
} from "@/lib/engine";

/**
 * Season MVP (WEB-25): the roster player with the highest season-total Fantasy Ranking (FR).
 *
 * FR is the engine's method (docs/scoring-formulas.md in the analyst repo, lib/engine/scoring.ts fantasyRankingOf):
 * category z-scores, each z above 1 squashed to 1 + ln(z), then the fixed FV_WEIGHTS, then Minus 1 (drop the worst
 * weighted category). The z-scores are the engine's "total" list method (lib/engine/rank.ts): season totals against a
 * yardstick built from every player in the pool's season totals (buildBaseline over the whole pool). All numbers are
 * Yahoo's own season stats for that league; nothing is estimated. The pool is every player rostered in the league
 * (Yahoo status=T).
 *
 * Only the nine standard categories count. A category the league does not score has no Yahoo numbers and is left out
 * of FR entirely (it cannot be the dropped category); categories outside the nine are reported in `not_counted`.
 * Fantasy Value (unsquashed, nothing dropped) is reported alongside for reference.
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
  /** Season-total Fantasy Ranking (what the MVP is picked by), unrounded. */
  fantasy_ranking: number;
  /** The category Minus 1 dropped for this player. */
  dropped: Category;
  /** Season-total Fantasy Value (raw z x weights, nothing dropped), unrounded; for reference only. */
  fantasy_value: number;
  /** Scored percentages left at 0 because Yahoo sent no made/attempted for some player. */
  shooting_missing: ("FG%" | "FT%")[];
  not_counted: string[];
  /** Number of players in the yardstick. */
  pool_size: number;
};

/**
 * Fantasy Ranking from category z-scores over the categories the league scores: the engine's squash, weights and
 * Minus 1. With all nine scored this is exactly the engine's fantasyRankingOf.
 */
export function rankingOf(rawZ: Record<Category, number>, scored: Category[]): { score: number; dropped: Category } {
  const z = Object.fromEntries(Object.entries(rawZ).map(([c, v]) => [c, squashZ(v)])) as Record<Category, number>;
  const k = contributions(z);
  let dropped = scored[0]!;
  for (const c of scored) if (k[c] < k[dropped]) dropped = c;
  return { score: minusOne(scored.map((c) => k[c])), dropped };
}

/**
 * The team player with the highest season-total Fantasy Ranking. `pool` is every rostered player in the league that
 * season (the yardstick); when it is empty the team's own players are the yardstick.
 */
export function pickSeasonMvp(team: MvpPlayer[], pool: MvpPlayer[], cats: YahooCat[]): MvpPick | null {
  const map = mapCategories(cats);
  const scored = Object.keys(map.ids) as Category[];
  const named = team.filter((p) => p.name);
  if (named.length === 0 || scored.length === 0) return null;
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
    const z = categoryZ(seasonTotals(p.stats, map).totals, baseline);
    const fr = rankingOf(z, scored);
    if (!best || fr.score > best.fantasy_ranking) {
      best = {
        player: p, fantasy_ranking: fr.score, dropped: fr.dropped, fantasy_value: fantasyValueOf(z),
        shooting_missing: [], not_counted: map.notCounted, pool_size: base.length,
      };
    }
  }
  if (best) best.shooting_missing = [...missing].sort();
  return best;
}
