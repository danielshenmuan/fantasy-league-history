"use client";

import { useState } from "react";
import type { HealthReport, HealthResult, NameProblem } from "@/lib/health";
import { HealthReportView } from "./HealthReportView";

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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNames([]);
    try {
      const res = await fetch("/api/health-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ teams: Number(teams), rosterSpots: Number(rosterSpots), players: parseRoster(roster) }),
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

  function pickOption(input: string, option: string) {
    setRoster((text) => text.split("\n").map((line) => (line.trim().replace(IL_SUFFIX, "").trim() === input ? line.replace(input, option) : line)).join("\n"));
    setNames((list) => list.filter((n) => n.input !== input));
  }

  return (
    <div className="space-y-16">
      <form onSubmit={submit} className="space-y-4 rounded-[20px] bg-parchment p-6" aria-labelledby="your-team">
        <h2 id="your-team" className="title-2">Your team</h2>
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
