import type {
  H2HRecord,
  LeagueHistory,
  Manager,
  ManagerStats,
  PlayoffResult,
  Season,
  StatCategory,
  TeamSeason,
} from "../types";
import { YahooClient } from "./client";

type AnyObj = Record<string, any>;

function arr<T = AnyObj>(v: T | T[] | undefined): T[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : fallback;
}

function extractLeagueNode(parsed: AnyObj): AnyObj {
  return parsed?.fantasy_content?.league ?? parsed?.league ?? {};
}

export type SeasonMeta = {
  league_name: string;
  season: number;
  num_teams: number;
  renew: string | null;
  is_finished: boolean;
  start_week: number;
  end_week: number;
  num_playoff_teams: number | null;
};

export function parseLeagueMeta(league: AnyObj): SeasonMeta {
  // Yahoo exposes `renew` = previous season's league (format "gamekey_leagueid"),
  // and `renewed` = next season's league. We walk backwards via `renew`.
  const renewRaw = league.renew;
  const renew = renewRaw && String(renewRaw).trim() !== "" ? String(renewRaw) : null;
  const playoffTeams = num(league?.settings?.num_playoff_teams, NaN);
  const usesPlayoff = String(league?.settings?.uses_playoff ?? "1") !== "0";
  return {
    league_name: String(league.name ?? ""),
    season: num(league.season),
    num_teams: num(league.num_teams),
    renew,
    is_finished: String(league.is_finished ?? "") === "1",
    start_week: num(league.start_week, 1) || 1,
    end_week: num(league.end_week, 0),
    num_playoff_teams: usesPlayoff && Number.isFinite(playoffTeams) ? playoffTeams : usesPlayoff ? null : 0,
  };
}

async function fetchLeagueMeta(client: YahooClient, league_key: string): Promise<SeasonMeta> {
  const parsed = await client.get<AnyObj>(`/league/${league_key};out=settings`);
  return parseLeagueMeta(extractLeagueNode(parsed));
}

async function fetchLeagueStandings(
  client: YahooClient,
  league_key: string,
): Promise<AnyObj[]> {
  const parsed = await client.get<AnyObj>(`/league/${league_key}/standings`);
  const league = extractLeagueNode(parsed);
  const teamsNode = league?.standings?.teams?.team ?? league?.teams?.team ?? [];
  return arr(teamsNode);
}

function extractPointsScored(team: AnyObj): number {
  const stats = arr(team?.team_stats?.stats?.stat);
  const scored = stats.find((s) => num(s.stat_id) === 12);
  if (scored) return num(scored.value);
  return num(team?.team_standings?.points_for);
}

/**
 * A finished season's playoff result from Yahoo's final rank and the league's own
 * playoff team count (seed = regular-season finish). Unfinished seasons have none yet.
 */
export function playoffResult(
  rank: number,
  seed: number | null,
  finished: boolean,
  numPlayoffTeams: number | null,
): PlayoffResult {
  if (!finished || !rank) return "none";
  if (numPlayoffTeams === 0) return rank === 1 ? "champion" : "none";
  if (rank === 1) return "champion";
  if (rank === 2) return "runner_up";
  const n = numPlayoffTeams ?? 6;
  const inPlayoffs = seed != null && seed > 0 ? seed <= n : rank <= n;
  if (!inPlayoffs) return "none";
  if (rank <= 4) return "semifinal";
  return "quarterfinal";
}

/**
 * Yahoo now sends the literal guid "--hidden--" for every manager (seen Dec 2026), so the
 * guid can no longer tell managers apart. The site's manager key is, in order:
 * the real guid; else the manager's Yahoo nickname (links one person across seasons);
 * else the team key (that season only). Keys are URL-safe because they appear in links.
 */
export function isRealGuid(guid: unknown): boolean {
  const g = String(guid ?? "").trim();
  return g !== "" && !/hidden/i.test(g);
}

export function managerKeyOf(manager: AnyObj, teamKey: string): string {
  if (isRealGuid(manager?.guid)) return String(manager.guid).trim();
  const nick = String(manager?.nickname ?? "").trim();
  if (nick && !/hidden/i.test(nick)) return `n.${Buffer.from(nick, "utf-8").toString("base64url")}`;
  return `t.${teamKey}`;
}

/** Two teams in one season must never share a key: fall back to their team keys. */
export function dedupeSeasonKeys(rows: TeamSeason[]): TeamSeason[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.manager_guid, (counts.get(r.manager_guid) ?? 0) + 1);
  return rows.map((r) => ((counts.get(r.manager_guid) ?? 0) > 1 ? { ...r, manager_guid: `t.${r.team_key}` } : r));
}

/** A team logo the manager uploaded (Yahoo's stock logos live on s.yimg.com and are shared). */
export function customLogo(url: unknown): string | null {
  const u = String(url ?? "").trim();
  if (!u || /s\.yimg\.com|\/dflt|default/i.test(u)) return null;
  return u;
}

/**
 * When Yahoo hides the nickname too (older seasons), a team only has a team-key id.
 * Link it to a known manager from another season by, in order: the same custom team logo,
 * else the same exact team name. The match must be unique in both seasons and the manager
 * must not already have a team in this season. The nearest season is tried first, so a
 * manager who sat out a season still links (e.g. 2022 -> 2024).
 */
export function linkByTeamName(seasons: Season[]): void {
  const sorted = [...seasons].sort((a, b) => a.year - b.year);
  const uniqueBy = (rows: TeamSeason[], f: (r: TeamSeason) => string | null) => {
    const m = new Map<string, TeamSeason | null>();
    for (const r of rows) {
      const k = f(r);
      if (k) m.set(k, m.has(k) ? null : r);
    }
    return m;
  };
  const byLogo = (r: TeamSeason) => customLogo(r.team_logo);
  const byName = (r: TeamSeason) => r.team_name.trim() || null;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < sorted.length; i++) {
      const target = sorted[i];
      const used = new Set(target.standings.map((r) => r.manager_guid));
      const others = sorted
        .map((s, j) => ({ s, d: Math.abs(j - i), later: j > i }))
        .filter((o) => o.d > 0)
        .sort((a, b) => a.d - b.d || Number(b.later) - Number(a.later));
      for (const row of target.standings) {
        if (!row.manager_guid.startsWith("t.")) continue;
        let found: string | null = null;
        for (const f of [byLogo, byName]) {
          const key = f(row);
          if (!key || uniqueBy(target.standings, f).get(key) !== row) continue;
          for (const { s } of others) {
            const match = uniqueBy(s.standings, f).get(key);
            if (match && !match.manager_guid.startsWith("t.") && !used.has(match.manager_guid)) {
              found = match.manager_guid;
              break;
            }
          }
          if (found) break;
        }
        if (found) {
          used.add(found);
          row.manager_guid = found;
          changed = true;
        }
      }
    }
  }
}

export function parseTeam(team: AnyObj): TeamSeason {
  const managersNode = arr(team.managers?.manager);
  const primaryManager = managersNode[0] ?? {};
  const standings = team.team_standings ?? {};
  const outcome = standings.outcome_totals ?? {};
  const rank = num(standings.rank);
  const seed = standings.playoff_seed != null ? num(standings.playoff_seed) : null;
  return {
    manager_guid: managerKeyOf(primaryManager, String(team.team_key ?? "")),
    team_key: String(team.team_key ?? ""),
    team_name: String(team.name ?? ""),
    final_rank: rank,
    wins: num(outcome.wins),
    losses: num(outcome.losses),
    ties: num(outcome.ties),
    points_for: extractPointsScored(team),
    points_against: num(standings.points_against),
    playoff_seed: seed,
    playoff_result: "none",
    team_logo: customLogo(arr(team.team_logos?.team_logo)[0]?.url),
  };
}

async function fetchSeason(
  client: YahooClient,
  link: ChainLink,
): Promise<Season> {
  const { league_key, year } = link;
  try {
    const rawTeams = await fetchLeagueStandings(client, league_key);
    const standings = dedupeSeasonKeys(rawTeams.map(parseTeam))
      .map((t) => ({ ...t, playoff_result: playoffResult(t.final_rank, t.playoff_seed, link.is_finished, link.num_playoff_teams) }))
      .sort((a, b) => a.final_rank - b.final_rank);
    return {
      year,
      league_key,
      standings,
      champion_guid: null,
      regular_season_winner_guid: null,
      last_place_guid: null,
      finished: link.is_finished,
      num_playoff_teams: link.num_playoff_teams,
    };
  } catch (err) {
    console.warn(`[history] season ${year} (${league_key}) failed:`, err instanceof Error ? err.message.slice(0, 120) : err);
    return {
      year,
      league_key,
      standings: [],
      champion_guid: null,
      regular_season_winner_guid: null,
      last_place_guid: null,
      partial: true,
      finished: link.is_finished,
      num_playoff_teams: link.num_playoff_teams,
    };
  }
}

/** Trophy-case keys, only for finished seasons. */
export function setSeasonHonours(season: Season): void {
  const st = season.standings;
  if (season.finished === false || st.length === 0) {
    season.champion_guid = null;
    season.regular_season_winner_guid = null;
    season.last_place_guid = null;
    return;
  }
  season.champion_guid = st.find((t) => t.final_rank === 1)?.manager_guid ?? null;
  season.regular_season_winner_guid =
    (st.find((t) => t.playoff_seed === 1) ?? [...st].sort((a, b) => b.wins - a.wins)[0])?.manager_guid ?? null;
  season.last_place_guid = [...st].sort((a, b) => b.final_rank - a.final_rank)[0]?.manager_guid ?? null;
}

type ChainLink = SeasonMeta & { league_key: string; year: number };

async function walkRenewalChain(client: YahooClient, currentKey: string): Promise<ChainLink[]> {
  const chain: ChainLink[] = [];
  let key: string | null = currentKey;
  const seen = new Set<string>();
  while (key && !seen.has(key)) {
    seen.add(key);
    try {
      const meta = await fetchLeagueMeta(client, key);
      chain.push({ ...meta, league_key: key, year: meta.season });
      if (!meta.renew) break;
      const rf = meta.renew;
      if (rf.includes(".l.")) {
        key = rf;
      } else if (rf.includes("_")) {
        const [gk, lid] = rf.split("_");
        key = `${gk}.l.${lid}`;
      } else {
        break;
      }
    } catch (err) {
      console.warn(`[history] chain walk stopped at ${key}:`, err instanceof Error ? err.message.slice(0, 120) : err);
      break;
    }
  }
  return chain;
}

// ── Scoreboard / H2H ────────────────────────────────────────────────────────

/**
 * Add one season's matchups to h2h. Only completed matchups count (status "postevent");
 * future and live weeks and consolation games are skipped. A tie needs Yahoo's is_tied flag.
 */
export function addMatchups(
  league: AnyObj,
  teamKeyToGuid: Record<string, string>,
  h2h: Record<string, Record<string, H2HRecord>>,
) {
  function ensure(a: string, b: string) {
    h2h[a] ??= {};
    h2h[a][b] ??= { wins: 0, losses: 0, ties: 0 };
  }
  for (const sb of arr(league?.scoreboard)) {
    for (const matchup of arr(sb?.matchups?.matchup)) {
      if (String(matchup.status ?? "") !== "postevent") continue;
      if (String(matchup.is_consolation ?? "0") === "1") continue;
      const sides = arr(matchup.teams?.team);
      if (sides.length !== 2) continue;
      const [side_a, side_b] = sides;
      const guid_a = teamKeyToGuid[String(side_a.team_key ?? "")];
      const guid_b = teamKeyToGuid[String(side_b.team_key ?? "")];
      if (!guid_a || !guid_b || guid_a === guid_b) continue;

      ensure(guid_a, guid_b);
      ensure(guid_b, guid_a);
      const winnerKey = String(matchup.winner_team_key ?? "");
      if (String(matchup.is_tied ?? "0") === "1") {
        h2h[guid_a][guid_b].ties++; h2h[guid_b][guid_a].ties++;
      } else if (winnerKey === String(side_a.team_key)) {
        h2h[guid_a][guid_b].wins++; h2h[guid_b][guid_a].losses++;
      } else if (winnerKey === String(side_b.team_key)) {
        h2h[guid_b][guid_a].wins++; h2h[guid_a][guid_b].losses++;
      }
    }
  }
}

async function addSeasonH2H(
  client: YahooClient,
  season: Season,
  link: ChainLink,
  h2h: Record<string, Record<string, H2HRecord>>,
): Promise<void> {
  // Same manager keys as the standings, so H2H lines up with the leaderboard.
  const teamKeyToGuid: Record<string, string> = {};
  for (const t of season.standings) {
    if (t.team_key && t.manager_guid) teamKeyToGuid[t.team_key] = t.manager_guid;
  }
  const end = link.end_week > 0 ? link.end_week : 24;
  const weeks: number[] = [];
  for (let w = link.start_week || 1; w <= end; w++) weeks.push(w);
  try {
    const parsed = await client.get<AnyObj>(`/league/${season.league_key}/scoreboard;week=${weeks.join(",")}`);
    addMatchups(extractLeagueNode(parsed), teamKeyToGuid, h2h);
  } catch (err) {
    console.warn(`[history] H2H ${season.year} failed:`, err instanceof Error ? err.message.slice(0, 120) : err);
  }
}

// ── Leaderboard ──────────────────────────────────────────────────────────────

export function buildLeaderboard(
  managers: Manager[],
  seasons: Season[],
): ManagerStats[] {
  // All-time numbers use finished seasons only; the season in progress counts once it ends.
  seasons = seasons.filter((s) => s.finished !== false);
  return managers.map((manager) => {
    const played = seasons.filter((s) =>
      s.standings.some((t) => t.manager_guid === manager.manager_guid),
    );
    const teams = played.flatMap((s) =>
      s.standings.filter((t) => t.manager_guid === manager.manager_guid),
    );

    const total_wins = teams.reduce((n, t) => n + t.wins, 0);
    const total_losses = teams.reduce((n, t) => n + t.losses, 0);
    const total_ties = teams.reduce((n, t) => n + t.ties, 0);
    const total_games = total_wins + total_losses + total_ties;
    const ranks = teams.map((t) => t.final_rank).filter((r) => r > 0);

    return {
      manager_guid: manager.manager_guid,
      seasons_played: played.length,
      total_wins,
      total_losses,
      total_ties,
      win_rate: total_games > 0 ? total_wins / total_games : 0,
      championships: seasons.filter((s) => s.champion_guid === manager.manager_guid).length,
      runner_ups: teams.filter((t) => t.playoff_result === "runner_up").length,
      last_places: seasons.filter((s) => s.last_place_guid === manager.manager_guid).length,
      avg_finish: ranks.length > 0 ? ranks.reduce((a, b) => a + b, 0) / ranks.length : 0,
      best_finish: ranks.length > 0 ? Math.min(...ranks) : 0,
      worst_finish: ranks.length > 0 ? Math.max(...ranks) : 0,
      total_points_for: teams.reduce((n, t) => n + t.points_for, 0),
    };
  });
}

// ── Stat categories ──────────────────────────────────────────────────────────

async function fetchStatCategories(
  client: YahooClient,
  league_key: string,
): Promise<StatCategory[]> {
  try {
    const parsed = await client.get<AnyObj>(`/league/${league_key}/stat_categories`);
    const stats = arr(
      (parsed?.fantasy_content?.league as AnyObj)?.stat_categories?.stats?.stat,
    );
    const result: StatCategory[] = [];
    for (const s of stats) {
      // Only include actual scoring categories, not display-only ones (like GP)
      const posTypes = arr(s.position_types?.position_type);
      const isScoring = posTypes.some((pt: AnyObj) => num(pt.is_only_display_stat) === 0);
      if (!isScoring) continue;
      result.push({
        stat_id: num(s.stat_id),
        display_name: String(s.display_name ?? s.name ?? ""),
        sort_order: num(s.sort_order ?? 1),
      });
    }
    return result;
  } catch {
    return [];
  }
}

// ── Main builder ─────────────────────────────────────────────────────────────

export async function buildLeagueHistory(
  client: YahooClient,
  currentLeagueKey: string,
): Promise<LeagueHistory> {
  const chain = await walkRenewalChain(client, currentLeagueKey);
  if (chain.length === 0) {
    throw new Error(`No league metadata for ${currentLeagueKey}`);
  }

  const seasons = await Promise.all(chain.map((link) => fetchSeason(client, link)));
  seasons.sort((a, b) => a.year - b.year);
  linkByTeamName(seasons);
  seasons.forEach(setSeasonHonours);

  const managerMap = new Map<string, Manager>();
  for (const season of seasons) {
    for (const team of season.standings) {
      if (!team.manager_guid) continue;
      const existing = managerMap.get(team.manager_guid);
      if (!existing) {
        managerMap.set(team.manager_guid, {
          manager_guid: team.manager_guid,
          display_name: team.team_name,
          historical_names: [team.team_name],
          first_season: season.year,
          last_season: season.year,
        });
      } else {
        if (!existing.historical_names.includes(team.team_name)) {
          existing.historical_names.push(team.team_name);
        }
        existing.first_season = Math.min(existing.first_season, season.year);
        if (season.year >= existing.last_season) {
          existing.last_season = season.year;
          existing.display_name = team.team_name;
        }
      }
    }
  }

  const managers = [...managerMap.values()].sort((a, b) => a.first_season - b.first_season);
  const leaderboard = buildLeaderboard(managers, seasons);

  // H2H: every finished season, one scoreboard call each (calls are paced 1/s).
  const h2h: Record<string, Record<string, H2HRecord>> = {};
  const h2hSeasons = seasons.filter((s) => s.finished !== false && !s.partial);
  const [, stat_categories] = await Promise.all([
    Promise.all(
      h2hSeasons.map((s) => addSeasonH2H(client, s, chain.find((c) => c.league_key === s.league_key)!, h2h)),
    ),
    fetchStatCategories(client, currentLeagueKey),
  ]);

  const current = chain.find((c) => c.league_key === currentLeagueKey) ?? chain[0];
  return {
    league_key: currentLeagueKey,
    league_name: current.league_name,
    num_teams: current.num_teams,
    seasons_covered: seasons.map((s) => s.year),
    fetched_at: new Date().toISOString(),
    managers,
    seasons,
    h2h,
    leaderboard,
    stat_categories,
  };
}
