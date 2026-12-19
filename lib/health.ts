import "server-only";
import { analyze, analyzeLeague, isStandardNine, parseCategories, type AnalyzeInput, type Snapshot } from "@/lib/engine";

/**
 * Team Health Check on the analyst plugin's engine (lib/engine, a pinned copy: see lib/engine/ENGINE.md).
 * The site only reads the nightly data file, calls the engine, and reshapes its answer for the page;
 * every number comes from the engine, so the site and the plugin agree.
 */

export const SNAPSHOT_URL = "https://storage.googleapis.com/fantasy-survivors-analyst-data/snapshot.json";

export type Band = "elite" | "strong" | "neutral" | "weak";
export type Confidence = "high" | "medium" | "low" | "none";

/** How a Yahoo league scores, as the engine names it; "unknown" when Yahoo's scoring type is not one the engine knows. */
export type LeagueFormat = "h2h_each_category" | "h2h_one_win" | "roto" | "points" | "unknown";
const FORMATS: readonly LeagueFormat[] = ["h2h_each_category", "h2h_one_win", "roto", "points", "unknown"];

export type HealthRequest = {
  teams: number;
  rosterSpots: number;
  players: { name: string; il?: boolean }[];
  /** From the user's Yahoo league (issue #33): its scored categories. Without them the engine's nine categories are used. */
  categories?: string[];
  format?: LeagueFormat;
};

export type HealthCategory = { key: string; label: string; hint?: string; percentile: number; band: Band };
export type HealthPlayer = { name: string; confidence: Confidence; note: string; il: boolean; counted: boolean };
export type NameProblem = { input: string; kind: "ambiguous" | "not_found"; options: string[] };

export type HealthReport = {
  ok: true;
  league: string;
  categories: HealthCategory[];
  roster: HealthPlayer[];
  assumptions: string[];
  warnings: string[];
  dataDate: string;
  engineVersion: string;
};
export type HealthResult = HealthReport | { ok: false; names: NameProblem[] } | { ok: false; error: string };

const LABELS: Record<string, { label: string; hint?: string }> = {
  PTS: { label: "Points" },
  REB: { label: "Rebounds" },
  AST: { label: "Assists" },
  STL: { label: "Steals" },
  BLK: { label: "Blocks" },
  "3PM": { label: "3-pointers" },
  "FG%": { label: "Field goal %" },
  "FT%": { label: "Free throw %" },
  TO: { label: "Turnovers", hint: "fewer is better" },
  MIN: { label: "Minutes" },
  FGM: { label: "Field goals made" },
  FGA: { label: "Field goal attempts" },
  FTM: { label: "Free throws made" },
  FTA: { label: "Free throw attempts" },
  "3PA": { label: "3-point attempts" },
  "3P%": { label: "3-point %" },
  OREB: { label: "Offensive rebounds" },
  DREB: { label: "Defensive rebounds" },
  PF: { label: "Personal fouls", hint: "fewer is better" },
  "A/T": { label: "Assist-to-turnover ratio" },
  DD: { label: "Double-doubles" },
  TD: { label: "Triple-doubles" },
};

export async function loadSnapshot(): Promise<Snapshot> {
  // The exporter refreshes the file nightly (about 01:20 ET); an hour of caching is plenty.
  const res = await fetch(SNAPSHOT_URL, { next: { revalidate: 3600 } });
  if (!res.ok) throw new Error(`snapshot download failed: HTTP ${res.status}`);
  return (await res.json()) as Snapshot;
}

/** Engine warnings are written for an assistant ("Tell the user."); keep the part meant for the reader. */
function readerText(w: string): string {
  return w.replace(/^WARNING: /, "").replace(/\s*Tell the user[^.]*\.$/, "").trim();
}

export function validate(body: unknown): HealthRequest | string {
  const b = body as Partial<HealthRequest> | null;
  if (!b || typeof b !== "object") return "Send teams, rosterSpots and players.";
  const teams = Number(b.teams), rosterSpots = Number(b.rosterSpots);
  if (!Number.isInteger(teams) || teams < 4 || teams > 30) return "Teams must be a whole number from 4 to 30.";
  if (!Number.isInteger(rosterSpots) || rosterSpots < 5 || rosterSpots > 20) return "Roster spots must be a whole number from 5 to 20 (not counting IL).";
  if (!Array.isArray(b.players)) return "List at least one player.";
  const players = b.players
    .map((p) => ({ name: String(p?.name ?? "").trim().slice(0, 60), il: Boolean(p?.il) }))
    .filter((p) => p.name);
  if (players.length === 0) return "List at least one player.";
  if (players.length > 30) return "That is more than 30 players.";
  const out: HealthRequest = { teams, rosterSpots, players };
  if (b.format !== undefined) {
    if (!FORMATS.includes(b.format as LeagueFormat)) return "Unknown league format.";
    out.format = b.format as LeagueFormat;
  }
  if (b.categories !== undefined) {
    if (!Array.isArray(b.categories) || b.categories.length > 25 || b.categories.some((c) => typeof c !== "string" || !c.trim() || c.length > 40)) {
      return "Categories must be a list of up to 25 category names.";
    }
    out.categories = b.categories.map((c) => c.trim());
  }
  return out;
}

/**
 * Issue #33: a league that is not scored on the standard nine categories gets its own categories, or a plain
 * "not supported" instead of nine-category numbers. Returns the error to show, or null when the check can run.
 */
function unsupported(req: HealthRequest): string | null {
  if (req.format === "points") {
    return "This is a points league. The Health Check rates a team category by category, so it can't score a points league yet, and it won't show category numbers that don't fit your league.";
  }
  if (req.format === "unknown") {
    return "Yahoo lists a scoring type for this league that the Health Check doesn't know yet, so it won't guess with the standard nine categories.";
  }
  if (req.categories) {
    try {
      parseCategories(req.categories);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      const names = /^unsupported categories: ([^.]*)\./.exec(m)?.[1];
      return names
        ? `Your league scores ${names}, which the Health Check can't measure yet, so it won't show numbers for a different set of categories.`
        : "The Health Check can't score this league's categories yet.";
    }
  }
  return null;
}

export function runHealthCheck(req: HealthRequest, snapshot: Snapshot, today = new Date().toISOString().slice(0, 10)): HealthResult {
  const blocked = unsupported(req);
  if (blocked) return { ok: false, error: blocked };
  const input: AnalyzeInput = {
    league: { teams: req.teams, roster_spots: req.rosterSpots },
    roster: req.players.map((p) => ({ name: p.name, ...(p.il ? { status: "IL" as const } : {}) })),
    as_of: today,
  };
  let out;
  try {
    out = analyze(input, snapshot);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }

  // As in the plugin: a name that fits several players, or none, is asked about before any result is shown.
  const names: NameProblem[] = (out.names ?? [])
    .filter((n) => n.status !== "matched")
    .map((n) => ({
      input: n.input,
      kind: n.status as NameProblem["kind"],
      options: (n.status === "ambiguous" ? n.candidates : n.closest)?.map((c) => c.name) ?? [],
    }));
  if (names.length) return { ok: false, names };

  // The engine leaves out the simulated-draft categories when it is given the leaguemates' rosters (analyst #210). The Health
  // Check never sends them, so this only guards against a future change in how it calls the engine.
  if (!out.categories) return { ok: false, error: "The team check returned no category results." };
  let categories: HealthCategory[] = Object.entries(out.categories)
    .map(([key, c]) => ({ key, ...(LABELS[key] ?? { label: key }), percentile: Math.round(c.percentile), band: c.band as Band }))
    .sort((a, b) => b.percentile - a.percentile);

  let roster = out.players.map((p) => ({
    name: p.name,
    confidence: p.confidence as Confidence,
    note: p.status === "IL" ? "On IL: not counted." : p.note,
    il: p.status === "IL",
    counted: p.counted,
  }));
  let assumptions = out.assumptions;
  let engineWarnings = out.warnings ?? [];

  // Issue #33: the league's own categories. The engine scores any set other than the standard nine on its
  // any-category path, as the plugin's team check does; the players' data notes above don't depend on the categories.
  const codes = req.categories ? parseCategories(req.categories) : null;
  if (codes && !isStandardNine(codes)) {
    let league;
    try {
      // No format: a roto league would need every team's season totals, which the Health Check doesn't read.
      league = analyzeLeague({ ...input, league: { ...input.league, categories: req.categories } }, snapshot) as {
        ranking?: { category: string; band: string; percentile: number }[];
        assumptions?: string[];
        warnings?: string[];
        percentile_basis?: { say?: string };
      };
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
    categories = (league.ranking ?? []).map((r) => ({ key: r.category, ...(LABELS[r.category] ?? { label: r.category }), percentile: r.percentile, band: r.band as Band }));
    // On this path every active player counts, bench included (engine issue #209).
    roster = roster.map((p) => ({ ...p, counted: !p.il }));
    assumptions = [...(league.assumptions ?? []), ...(league.percentile_basis?.say ? [league.percentile_basis.say] : [])];
    engineWarnings = league.warnings ?? [];
  }
  if (req.format === "roto") {
    assumptions = [...assumptions, "Your league is rotisserie: each percentile compares your team with typical drafted teams, not with your league's standings."];
  }

  const warnings = engineWarnings
    // The scoring format only matters for weekly matchups, which the Health Check does not show.
    .filter((w) => !/Scoring format not set/.test(w))
    .map(readerText);

  return {
    ok: true,
    league: `${req.teams} teams · ${categories.length} categories · ${req.rosterSpots} roster spots`,
    categories,
    roster,
    assumptions,
    warnings,
    dataDate: snapshot.generated_at.slice(0, 10),
    engineVersion: out.engine_version,
  };
}
