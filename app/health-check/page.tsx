import type { Metadata } from "next";
import Link from "next/link";
import { loadSnapshot, runHealthCheck, type HealthReport } from "@/lib/health";
import { HealthCheckForm } from "./HealthCheckForm";

export const metadata: Metadata = {
  title: "Team Health Check — Fantasy League History",
  description: "See which categories your fantasy basketball roster wins, and where it is thin.",
};

// Re-score the sample team with each night's data.
export const revalidate = 3600;

const SAMPLE_ROSTER = [
  "James Harden", "Josh Giddey", "Darius Garland", "Jayson Tatum", "Cameron Boozer", "Quentin Grimes", "Onyeka Okongwu",
  "Damian Lillard", "Kevin Porter Jr.", "Dereck Lively II", "Kristaps Porzingis", "Herbert Jones", "Gui Santos", "Max Strus IL",
];

async function sampleReport(): Promise<HealthReport | null> {
  try {
    const r = runHealthCheck(
      {
        teams: 14,
        rosterSpots: 13,
        players: SAMPLE_ROSTER.map((n) => (n.endsWith(" IL") ? { name: n.slice(0, -3), il: true } : { name: n })),
      },
      await loadSnapshot(),
    );
    return r.ok ? r : null;
  } catch {
    return null;
  }
}

export default async function HealthCheckPage() {
  const initial = await sampleReport();

  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl space-y-16 px-6 pb-24 pt-8">
        <header className="space-y-3">
          <Link href="/" className="callout text-primary">&lsaquo; Home</Link>
          <p className="caption pt-2 text-ink-48">Team Health Check · preview</p>
          <h1 className="title-hero">Where your team stands.</h1>
          <p className="max-w-xl text-[1.3125rem] leading-snug text-ink-48">
            Every category, compared with 500 simulated drafts in a league like yours.
          </p>
        </header>

        <HealthCheckForm initial={initial} sampleRoster={SAMPLE_ROSTER.join("\n")} />

        <section className="rounded-[20px] bg-tile p-8 text-white">
          <h2 className="headline">Same engine as the Fantasy Analyst plugin.</h2>
          <p className="callout mt-2 text-white/70">
            Every number here comes from the analyst engine and the nightly player data, so the site and the plugin agree.
            Pick your team from Yahoo to check it without typing; we read it live and keep no copy.
          </p>
        </section>
      </div>
    </main>
  );
}
