import type { LeagueHistory } from "./types";

/**
 * Keeps the league the user just loaded in this tab's memory, so moving between the
 * league page and a manager page doesn't re-read Yahoo. Nothing is written to
 * sessionStorage, localStorage or the server: Yahoo data may only be shown, not stored,
 * and it is gone when the tab is closed or reloaded.
 */
const inMemory = new Map<string, LeagueHistory>();

export function getCachedHistory(league_key: string): LeagueHistory | null {
  return inMemory.get(league_key) ?? null;
}

export function setCachedHistory(history: LeagueHistory): void {
  inMemory.set(history.league_key, history);
}
