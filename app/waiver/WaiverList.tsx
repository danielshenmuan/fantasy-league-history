"use client";

import { useState } from "react";
import YahooTeamPicker, { type PickedTeam } from "@/app/components/YahooTeamPicker";

type Row = {
  order: number;
  player_key: string;
  name: string;
  nba_team: string;
  positions: string[];
  status: string;
  injury_note: string;
  percent_owned: number | null;
  percent_owned_delta: number | null;
  on_waivers: boolean;
};

const WINDOWS = [
  { key: "lastweek", label: "Last week" },
  { key: "lastmonth", label: "Last month" },
  { key: "season", label: "Season" },
] as const;

/** Free agents and waiver players in the user's league, read live from Yahoo on each view. */
export default function WaiverList() {
  const [team, setTeam] = useState<PickedTeam | null>(null);
  const [window, setWindow] = useState<(typeof WINDOWS)[number]["key"]>("lastweek");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(t: PickedTeam, w: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/yahoo/free-agents?league_key=${encodeURIComponent(t.league_key)}&window=${w}`);
      if (!res.ok) {
        setError(res.status === 401 ? "Your Yahoo sign-in expired. Sign in again." : "Yahoo didn't answer. Try again in a minute.");
        setRows(null);
        return;
      }
      setRows(((await res.json()) as { players: Row[] }).players);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4 rounded-[20px] bg-parchment p-6">
        <YahooTeamPicker
          next="/waiver"
          label="Show free agents"
          busy={busy}
          onPick={(t) => {
            setTeam(t);
            void load(t, window);
          }}
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Rank window">
          <span className="caption text-ink-48">Rank by</span>
          {WINDOWS.map((w) => (
            <button
              key={w.key}
              type="button"
              aria-pressed={window === w.key}
              onClick={() => {
                setWindow(w.key);
                if (team) void load(team, w.key);
              }}
              className="chip-filter"
            >
              {w.label}
            </button>
          ))}
        </div>
        {error && <p className="callout text-danger" role="alert">{error}</p>}
      </div>

      {rows && team && (
        <section className="space-y-3" aria-label="Available players">
          <p className="caption text-ink-48">
            {team.league_name} · best available by Yahoo rank, {WINDOWS.find((w) => w.key === window)?.label.toLowerCase()}
          </p>
          {rows.length === 0 ? (
            <p className="callout text-ink-48">Yahoo returned no available players.</p>
          ) : (
            <ol className="divide-y divide-hairline rounded-[20px] bg-white">
              {rows.map((r) => (
                <li key={r.player_key} className="flex items-baseline gap-4 px-5 py-3">
                  <span className="caption w-6 shrink-0 text-right text-ink-48">{r.order}</span>
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold text-ink">{r.name}</span>{" "}
                    <span className="caption text-ink-48">
                      {r.nba_team} · {r.positions.join(", ")}
                      {r.on_waivers && " · on waivers"}
                    </span>
                    {r.status && (
                      <span className="caption block text-danger">
                        {r.status}
                        {r.injury_note && ` (${r.injury_note})`}
                      </span>
                    )}
                  </span>
                  <span className="caption shrink-0 text-right text-ink-48">
                    {r.percent_owned !== null ? `${r.percent_owned}% rostered` : ""}
                    {r.percent_owned_delta ? (
                      <span className={r.percent_owned_delta > 0 ? " text-success" : ""}>
                        {" "}
                        {r.percent_owned_delta > 0 ? `+${r.percent_owned_delta}` : r.percent_owned_delta}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}
