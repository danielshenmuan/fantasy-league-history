import type { Metadata } from "next";
import Link from "next/link";
import WaiverList from "./WaiverList";

export const metadata: Metadata = {
  title: "Waiver wire — Fantasy League History",
  description: "The best available players in your Yahoo league, by Yahoo rank over the last week, month or season.",
};

export default function WaiverPage() {
  return (
    <main className="flex-1">
      <div className="mx-auto max-w-3xl space-y-10 px-6 pb-24 pt-8">
        <header className="space-y-3">
          <Link href="/" className="callout text-primary">&lsaquo; Home</Link>
          <p className="caption pt-2 text-ink-48">Waiver wire · preview</p>
          <h1 className="title-hero">Who&apos;s free in your league.</h1>
          <p className="max-w-xl text-[1.3125rem] leading-snug text-ink-48">
            The best available players in your Yahoo league, ranked by how they&apos;ve actually played lately.
          </p>
        </header>
        <WaiverList />
      </div>
    </main>
  );
}
