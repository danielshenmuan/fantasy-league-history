# Fantasy Survivors: League History

The Fantasy Survivors website, live at [fantasy-league-history-sable.vercel.app](https://fantasy-league-history-sable.vercel.app). Next.js 16 (App Router) on Vercel. Free, no ads, no database.

## Pages

- **League History** (`/league/{league_key}`): sign in with Yahoo, pick a league, and see every season in its renewal chain: finishing position by year, head-to-head between every pair of managers, the all-time leaderboard, the trophy case and a page per manager. All-time numbers count finished seasons only; the season in progress shows as "in progress". A demo league (`/league/428.l.12345`) works without signing in.
- **Team Health Check** (`/health-check`): where a fantasy team is strong and weak in each category. Paste a roster, or pick your team from Yahoo after signing in. It runs a pinned copy of the [Fantasy Analyst](https://github.com/danielshenmuan/fantasy-basketball-analyst) engine (`lib/engine`) on the public nightly player file.
- **Waivers** (`/waiver`): the best available players in your Yahoo league.
- **Privacy** (`/privacy`, `/privacy/api`).

The site also swaps the Yahoo sign-in code for the Fantasy Analyst plugin (`/api/plugin/yahoo/*`), so the plugin never holds the app secret; nothing is kept.

Yahoo data is read live with each visitor's own sign-in and is not cached or stored. Every page says "Fantasy data provided by Yahoo Fantasy". Where every number comes from and the Yahoo rules the site follows: [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md).

## Develop

```bash
bun install
bun dev          # http://localhost:3000
bun test lib     # unit tests
bun run build    # production build
```

Sign-in needs `YAHOO_CLIENT_ID`, `YAHOO_CLIENT_SECRET`, `YAHOO_REDIRECT_URI` and `SESSION_SECRET` in `.env.local` (never committed). Without them, the demo league and the pasted-roster Health Check still work.

This Next.js version differs from older ones: read `AGENTS.md` before changing code.

## Engine copy

`lib/engine` is copied from the plugin repo by `scripts/sync-engine.sh [ref]`; the pinned commit is in `lib/engine/ENGINE.md`. Do not edit it by hand: change the engine in the plugin repo, then run the script again.

## Deploy

Vercel builds every branch as a preview and deploys `main` to production.
