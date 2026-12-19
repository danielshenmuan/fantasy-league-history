"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type League = { league_key: string; name: string; season: number | null };

type State =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error" }
  | { kind: "ready"; leagues: League[] };

/**
 * WEB-32: "Sign in with Yahoo, then pick your league" for League History, so nobody has to find a league URL.
 * Lists the signed-in user's NBA leagues from every season (read live, never stored) and opens the chosen league's history.
 */
export default function YahooLeaguePicker() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [choice, setChoice] = useState("");
  const [going, setGoing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/yahoo/leagues")
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) return setState({ kind: "signed_out" });
        if (!r.ok) return setState({ kind: "error" });
        const { leagues } = (await r.json()) as { leagues: League[] };
        setState({ kind: "ready", leagues });
        if (leagues[0]) setChoice(leagues[0].league_key);
      })
      .catch(() => !cancelled && setState({ kind: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") return <p className="callout text-ink-48">Checking your Yahoo sign-in…</p>;
  if (state.kind === "signed_out") {
    return (
      <a href="/api/auth/yahoo?next=/" className="btn btn-primary">
        Sign in with Yahoo
      </a>
    );
  }
  if (state.kind === "error") return <p className="callout text-ink-48">Yahoo didn&apos;t answer. Try again in a minute.</p>;
  if (state.leagues.length === 0) return <p className="callout text-ink-48">No NBA fantasy leagues found on this Yahoo account.</p>;

  const picked = state.leagues.find((l) => l.league_key === choice) ?? state.leagues[0];
  return (
    <div className="flex flex-col gap-3">
      <label className="callout text-left">
        <span className="block text-ink-48">Your Yahoo league</span>
        <select value={picked.league_key} onChange={(e) => setChoice(e.target.value)} className="field mt-1">
          {state.leagues.map((l) => (
            <option key={l.league_key} value={l.league_key}>
              {l.name}
              {l.season ? ` · ${l.season}-${String((l.season + 1) % 100).padStart(2, "0")}` : ""}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={going}
        onClick={() => {
          setGoing(true);
          router.push(`/league/${picked.league_key}`);
        }}
        className="btn btn-primary"
      >
        {going ? "Loading…" : "Show my league's history"}
      </button>
    </div>
  );
}
