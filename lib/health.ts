import "server-only";
import { analyze, type AnalyzeInput, type Snapshot } from "@/lib/engine";

/**
 * Team Health Check on the analyst plugin's engine (lib/engine, a pinned copy: see lib/engine/ENGINE.md).
 * The site only reads the nightly data file, calls the engine, and reshapes its answer for the page;
 * every number comes from the engine, so the site and the plugin agree.
 */

export const SNAPSHOT_URL = "https://storage.googleapis.com/fantasy-survivors-analyst-data/snapshot.json";

export type Band = "elite" | "strong" | "neutral" | "weak";
export type Confidence = "high" | "medium" | "low" | "none";

export type HealthRequest = {
  teams: number;
  rosterSpots: number;
  players: { name: string; il?: boolean }[];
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
  return { teams, rosterSpots, players };
}

export function runHealthCheck(req: HealthRequest, snapshot: Snapshot, today = new Date().toISOString().slice(0, 10)): HealthResult {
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
  const categories = Object.entries(out.categories)
    .map(([key, c]) => ({ key, ...(LABELS[key] ?? { label: key }), percentile: Math.round(c.percentile), band: c.band as Band }))
    .sort((a, b) => b.percentile - a.percentile);

  const roster = out.players.map((p) => ({
    name: p.name,
    confidence: p.confidence as Confidence,
    note: p.status === "IL" ? "On IL: not counted." : p.note,
    il: p.status === "IL",
    counted: p.counted,
  }));

  const warnings = (out.warnings ?? [])
    // The scoring format only matters for weekly matchups, which the Health Check does not show.
    .filter((w) => !/Scoring format not set/.test(w))
    .map(readerText);

  return {
    ok: true,
    league: `${req.teams} teams · ${categories.length} categories · ${req.rosterSpots} roster spots`,
    categories,
    roster,
    assumptions: out.assumptions,
    warnings,
    dataDate: snapshot.generated_at.slice(0, 10),
    engineVersion: out.engine_version,
  };
}
