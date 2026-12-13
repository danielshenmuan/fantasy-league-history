"use client";

import { useEffect, useState } from "react";

export type PickedTeam = { league_key: string; league_name: string; team_key: string; team_name: string; num_teams: number | null };

type State =
  | { kind: "loading" }
  | { kind: "signed_out" }
  | { kind: "error" }
  | { kind: "ready"; teams: PickedTeam[] };

/**
 * Lists the signed-in user's NBA teams from Yahoo (read live, never stored).
 * Signed out: a "Sign in with Yahoo" link that comes back to `next`.
 */
export default function YahooTeamPicker({
  next,
  label,
  onPick,
  busy = false,
}: {
  next: string;
  label: string;
  onPick: (team: PickedTeam) => void;
  busy?: boolean;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [choice, setChoice] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/yahoo/teams")
      .then(async (r) => {
        if (cancelled) return;
        if (r.status === 401) return setState({ kind: "signed_out" });
        if (!r.ok) return setState({ kind: "error" });
        const { teams } = (await r.json()) as { teams: PickedTeam[] };
        setState({ kind: "ready", teams });
        if (teams[0]) setChoice(teams[0].team_key);
      })
      .catch(() => !cancelled && setState({ kind: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") return <p className="callout text-ink-48">Checking your Yahoo sign-in…</p>;
  if (state.kind === "signed_out") {
    return (
      <a href={`/api/auth/yahoo?next=${encodeURIComponent(next)}`} className="btn btn-primary inline-block">
        Sign in with Yahoo
      </a>
    );
  }
  if (state.kind === "error") return <p className="callout text-ink-48">Yahoo didn&apos;t answer. Try again in a minute.</p>;
  if (state.teams.length === 0) return <p className="callout text-ink-48">No NBA fantasy teams found on this Yahoo account this season.</p>;

  const picked = state.teams.find((t) => t.team_key === choice) ?? state.teams[0];
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="callout">
        <span className="block text-ink-48">Your Yahoo team</span>
        <select
          value={picked.team_key}
          onChange={(e) => setChoice(e.target.value)}
          className="mt-1 max-w-xs rounded-[10px] border border-hairline bg-white px-3 py-2"
        >
          {state.teams.map((t) => (
            <option key={t.team_key} value={t.team_key}>
              {t.team_name} · {t.league_name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={() => onPick(picked)}
        className="rounded-full bg-primary px-6 py-2.5 font-semibold text-white disabled:opacity-50"
      >
        {busy ? "Loading…" : label}
      </button>
    </div>
  );
}
