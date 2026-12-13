import { readFile } from "node:fs/promises";
import path from "node:path";
import type { LeagueHistory } from "./types";

/**
 * The demo league is made-up data bundled with the site (not from Yahoo).
 *
 * There is deliberately no cache for real leagues: our Yahoo Fantasy API agreement
 * forbids storing or caching Yahoo data, so every real league is read live from
 * Yahoo with the signed-in user's own token and only shown in the page.
 */
export const DEMO_LEAGUE_KEY = "428.l.12345";

export async function readDemoLeague(): Promise<LeagueHistory | null> {
  try {
    const raw = await readFile(
      path.join(process.cwd(), "fixtures", `league-${DEMO_LEAGUE_KEY}.json`),
      "utf-8",
    );
    return JSON.parse(raw) as LeagueHistory;
  } catch {
    return null;
  }
}
