import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import LeagueForm from "@/app/components/LeagueForm";
import YahooLeaguePicker from "@/app/components/YahooLeaguePicker";
import YahooNotice from "@/app/components/YahooNotice";
import { YAHOO_SIGNIN_ENABLED } from "@/lib/flags";

const SOCIALS = [
  {
    label: "Facebook",
    href: "https://www.facebook.com/profile.php?id=100086952001076",
    svg: (
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
      </svg>
    ),
  },
  {
    label: "Threads",
    href: "https://www.threads.com/@fantasysurvivors",
    svg: (
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 192 192" fill="currentColor">
        <path d="M141.537 88.988a66 66 0 0 0-2.518-1.143c-1.482-27.307-16.403-42.94-41.457-43.1h-.34c-14.986 0-27.449 6.396-35.12 18.036l13.779 9.452c5.73-8.695 14.724-10.548 21.348-10.548h.229c8.249.053 14.474 2.452 18.503 7.129 2.932 3.405 4.893 8.111 5.864 14.05-7.314-1.243-15.224-1.626-23.68-1.14-23.82 1.371-39.134 15.264-38.105 34.568.522 9.792 5.4 18.216 13.735 23.719 7.047 4.652 16.124 6.927 25.557 6.412 12.458-.683 22.231-5.436 29.049-14.127 5.178-6.6 8.453-15.153 9.899-25.93 5.937 3.583 10.337 8.298 12.767 13.966 4.132 9.635 4.373 25.468-8.546 38.318-11.319 11.258-24.925 16.135-45.488 16.285-22.809-.169-40.06-7.484-51.275-21.742C35.236 139.966 29.808 120.682 29.605 96c.203-24.682 5.63-43.966 16.133-57.317C56.954 24.425 74.206 17.11 97.014 16.94c22.975.17 40.526 7.52 52.171 21.847 5.71 7.026 10.015 15.86 12.853 26.162l16.147-4.308c-3.44-12.68-8.853-23.606-16.219-32.668C147.036 9.607 125.202.195 97.15 0h-.3C68.822.194 47.239 9.643 32.934 28.069 20.006 44.479 13.314 67.575 13.01 96.04L13 96l.01.04c.304 28.464 7.006 51.559 19.934 67.969C48.239 182.358 69.822 191.806 96.85 192h.3c24.01-.172 43.08-6.606 57.807-20.174 18.943-17.78 18.91-41.437 12.476-55.568-4.686-10.919-13.64-19.64-25.896-25.27Zm-45.234 44.04c-10.426.583-21.24-4.097-21.82-14.135-.427-8.014 5.702-16.951 24.167-18.004 2.114-.122 4.19-.181 6.231-.181 6.032 0 11.676.586 16.836 1.693-1.913 23.84-14.771 30.027-25.414 30.627Z" />
      </svg>
    ),
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/fantasysurvivors",
    svg: (
      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </svg>
    ),
  },
];

export default function Home() {
  return (
    <main className="flex-1">
      {/* Hero: air is the pedestal */}
      <section className="mx-auto max-w-xl px-6 pb-16 pt-16 text-center sm:pt-24">
        <Image
          src="/logo.png"
          alt="Fantasy Survivors"
          width={80}
          height={80}
          className="mx-auto rounded-[20px]"
          priority
        />
        <h1 className="title-hero mt-8 text-ink">Fantasy League History</h1>
        <p className="mx-auto mt-4 max-w-md text-[1.3125rem] leading-snug text-ink-48">
          Your Yahoo Fantasy Basketball league&apos;s full history, visualized.
          {YAHOO_SIGNIN_ENABLED && " Sign in with Yahoo, pick your league, and we do the rest."}
        </p>
        <div className="mt-10">
          {YAHOO_SIGNIN_ENABLED ? (
            <div className="space-y-8">
              <YahooLeaguePicker />
              <div>
                <p className="callout mb-3 text-ink-48">Or paste your league URL</p>
                <Suspense>
                  <LeagueForm />
                </Suspense>
              </div>
            </div>
          ) : (
            <YahooNotice />
          )}
        </div>
      </section>

      {/* Parchment tile: surface change divides sections, not borders */}
      <section className="bg-parchment">
        <div className="mx-auto grid max-w-5xl gap-4 px-6 py-16 sm:grid-cols-2 lg:grid-cols-3">
          <Link href="/league/428.l.12345" className="rounded-[20px] bg-canvas p-8 text-ink no-underline transition-transform active:scale-[0.99]">
            <p className="caption text-ink-48">See it first</p>
            <h2 className="title-2 mt-2">Demo league</h2>
            <p className="mt-3 text-ink-48">Browse a full dashboard without signing in.</p>
            <p className="mt-6 text-primary">View the demo &rsaquo;</p>
          </Link>
          <Link href="/health-check" className="rounded-[20px] bg-canvas p-8 text-ink no-underline transition-transform active:scale-[0.99]">
            <p className="caption text-ink-48">New</p>
            <h2 className="title-2 mt-2">Team Health Check</h2>
            <p className="mt-3 text-ink-48">See which categories your roster wins, and where it&apos;s thin.</p>
            <p className="mt-6 text-primary">See a sample &rsaquo;</p>
          </Link>
          <Link href="/connect" className="rounded-[20px] bg-canvas p-8 text-ink no-underline transition-transform active:scale-[0.99]">
            <p className="caption text-ink-48">In your AI chat</p>
            <h2 className="title-2 mt-2">Ask about your team</h2>
            <p className="mt-3 text-ink-48">Matchup, pickups and trades for your Yahoo league, in Claude or ChatGPT.</p>
            <p className="mt-6 text-primary">Connect it &rsaquo;</p>
          </Link>
        </div>
      </section>

      <footer className="mx-auto max-w-xl px-6 py-12 text-center">
        <p className="caption text-ink-48">Follow Fantasy Survivors for more</p>
        <div className="mt-4 flex items-center justify-center gap-5">
          {SOCIALS.map((s) => (
            <a
              key={s.label}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-ink-48 transition-colors hover:text-primary"
              aria-label={s.label}
            >
              {s.svg}
            </a>
          ))}
        </div>
        <p className="caption mt-6 text-ink-48">
          <Link href="/privacy" className="text-ink-48 no-underline hover:text-primary">Privacy Policy</Link>
        </p>
      </footer>
    </main>
  );
}
