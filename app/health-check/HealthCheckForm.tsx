"use client";

import { useState } from "react";
import type { HealthReport, HealthResult, NameProblem } from "@/lib/health";
import { HealthReportView } from "./HealthReportView";
import YahooTeamPicker, { type PickedTeam } from "@/app/components/YahooTeamPicker";

/** "Max Strus IL", "Max Strus (IL)", "Max Strus, IL" mark a player on the injured list. */
const IL_SUFFIX = /[\s,(]+IL\)?\s*$/i;

function parseRoster(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => (IL_SUFFIX.test(line) ? { name: line.replace(IL_SUFFIX, "").trim(), il: true } : { name: line }));
}

export function HealthCheckForm({ initial, sampleRoster }: { initial: HealthReport | null; sampleRoster: string }) {
  const [roster, setRoster] = useState(sampleRoster);
  const [teams, setTeams] = useState("14");
  const [rosterSpots, setRosterSpots] = useState("13");
  const [report, setReport] = useState<HealthReport | null>(initial);
  const [isSample, setIsSample] = useState(true);
  const [names, setNames] = useState<NameProblem[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function check(body: { teams: number; rosterSpots: number; players: { name: string; il?: boolean }[]; format?: string; categories?: string[] }) {
    setBusy(true);
    setError("");
    setNames([]);
    try {
      const res = await fetch("/api/health-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as HealthResult;
      if (data.ok) {
        setReport(data);
        setIsSample(false);
      } else if ("names" in data) {
        setNames(data.names);
      } else {
        setError(data.error);
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    void check({ teams: Number(teams), rosterSpots: Number(rosterSpots), players: parseRoster(roster) });
  }

  /** Fill the form from the user's Yahoo team (read live) and run the check. */
  async function fromYahoo(team: PickedTeam) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/yahoo/team?team_key=${encodeURIComponent(team.team_key)}`);
      if (!res.ok) {
        setError(res.status === 401 ? "Your Yahoo sign-in expired. Sign in again." : "Yahoo didn't answer. Try again in a minute.");
        setBusy(false);
        return;
      }
      const t = (await res.json()) as {
        teams: number | null;
        roster_spots: number;
        format?: string;
        categories?: string[];
        players: { name: string; il: boolean }[];
      };
      const players = t.players.map((p) => ({ name: p.name, ...(p.il ? { il: true } : {}) }));
      const leagueTeams = t.teams ?? Number(teams);
      setRoster(players.map((p) => (p.il ? `${p.name} IL` : p.name)).join("\n"));
      setTeams(String(leagueTeams));
      setRosterSpots(String(t.roster_spots));
      // Issue #33: the league's own scoring, so a league that isn't on the standard nine categories gets its own.
      await check({
        teams: leagueTeams,
        rosterSpots: t.roster_spots,
        players,
        ...(t.format ? { format: t.format } : {}),
        ...(t.categories?.length ? { categories: t.categories } : {}),
      });
    } catch {
      setError("Something went wrong. Try again.");
      setBusy(false);
    }
  }

  function pickOption(input: string, option: string) {
    setRoster((text) => text.split("\n").map((line) => (line.trim().replace(IL_SUFFIX, "").trim() === input ? line.replace(input, option) : line)).join("\n"));
    setNames((list) => list.filter((n) => n.input !== input));
  }

  return (
    <div className="space-y-16">
      <form onSubmit={submit} className="space-y-4 rounded-[20px] bg-parchment p-6" aria-labelledby="your-team">
        <h2 id="your-team" className="title-2">Your team</h2>
        <YahooTeamPicker next="/health-check" label="Check this team" onPick={fromYahoo} busy={busy} />
        <p className="callout text-ink-48">Or paste a roster.</p>
        <p className="callout text-ink-48">
          One player per line. Add &ldquo;IL&rdquo; after a name for a player on the injured list.
        </p>
        <textarea
          value={roster}
          onChange={(e) => setRoster(e.target.value)}
          rows={10}
          className="w-full rounded-[14px] border border-hairline bg-white p-4 font-mono text-sm"
          aria-label="Roster, one player per line"
        />
        <div className="flex flex-wrap items-end gap-4">
          <label className="callout">
            <span className="block text-ink-48">Teams in league</span>
            <input type="number" min={4} max={30} value={teams} onChange={(e) => setTeams(e.target.value)}
              className="mt-1 w-24 rounded-[10px] border border-hairline bg-white px-3 py-2" />
          </label>
          <label className="callout">
            <span className="block text-ink-48">Roster spots (not IL)</span>
            <input type="number" min={5} max={20} value={rosterSpots} onChange={(e) => setRosterSpots(e.target.value)}
              className="mt-1 w-24 rounded-[10px] border border-hairline bg-white px-3 py-2" />
          </label>
          <button type="submit" disabled={busy}
            className="rounded-full bg-primary px-6 py-2.5 font-semibold text-white disabled:opacity-50">
            {busy ? "Checking…" : "Check my team"}
          </button>
        </div>
        {error && <p className="callout text-danger" role="alert">{error}</p>}
        {names.length > 0 && (
          <div className="space-y-3" role="alert">
            <p className="callout font-semibold">Which player did you mean?</p>
            {names.map((n) => (
              <div key={n.input} className="callout">
                <span className="text-ink-80">&ldquo;{n.input}&rdquo; {n.kind === "ambiguous" ? "fits more than one player" : "was not found"}.</span>
                {n.options.length > 0 && (
                  <span className="ml-2 inline-flex flex-wrap gap-2">
                    {n.options.map((o) => (
                      <button key={o} type="button" onClick={() => pickOption(n.input, o)} className="chip text-primary">{o}</button>
                    ))}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </form>

      {report ? (
        <div className="space-y-6">
          {isSample && <p className="caption text-ink-48">Showing the sample team above. Paste your own roster to check it.</p>}
          <HealthReportView report={report} />
        </div>
      ) : (
        <p className="callout text-ink-48">The player data could not be loaded right now. Try checking a team in a minute.</p>
      )}
    </div>
  );
}
