# Fantasy Survivors: League History

The Fantasy Survivors website, live at [fantasy-league-history-sable.vercel.app](https://fantasy-league-history-sable.vercel.app). Next.js 16 (App Router) on Vercel. Free, no ads, no database.

## Pages

- **League History** (`/league/{league_key}`): sign in with Yahoo, pick a league, and see every season in its renewal chain: finishing position by year, head-to-head between every pair of managers, the all-time leaderboard, the trophy case and a page per manager (with a Season MVP: the engine's Fantasy Value of Yahoo season totals, WEB-23; it stays on Fantasy Value, not Fantasy Ranking). All-time numbers count finished seasons only; the season in progress shows as "in progress". A demo league (`/league/428.l.12345`) works without signing in.
- **Team Health Check** (`/health-check`): where a fantasy team is strong and weak in each category. Paste a roster, or pick your team from Yahoo after signing in. It runs a pinned copy of the [Fantasy Analyst](https://github.com/danielshenmuan/fantasy-basketball-analyst) engine (`lib/engine`) on the public nightly player file.
- **Waivers** (`/waiver`): the best available players in your Yahoo league.
- **Connect** (`/connect`): how to add the hosted connector to ChatGPT or Claude on the web.
- **Privacy** (`/privacy`, `/privacy/api`).

The site also swaps the Yahoo sign-in code for the Fantasy Analyst plugin (`/api/plugin/yahoo/*`), so the plugin never holds the app secret; nothing is kept.

**Hosted connector** (`/api/mcp`, WEB-28): an MCP server for AI chats on the web (ChatGPT developer mode, claude.ai). It has its own OAuth (`/api/mcp/oauth/{register,authorize,token}` and `.well-known` metadata); the user's Yahoo token is sealed inside our token (`lib/mcp/seal.ts`, key derived from `SESSION_SECRET`), so the site still stores nothing. The tools are the plugin's Yahoo read and analysis tools, copied in with the engine. Deployed 2026-12-18; the live test in claude.ai and ChatGPT is still to do (analyst issue #144).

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

## Status and open work (2026-12-18)

Open issues (label `lane:web`): WEB-34 re-sync the engine copy (pinned to analyst dc23b84, before the 17 engine PRs merged later on Dec 18), WEB-33 Health Check from Yahoo ignores the league's categories (bug), WEB-32 pick a league after signing in instead of pasting a URL, WEB-31 `/connect` ChatGPT steps may be out of date, WEB-30 the site never mentions the AI chat connector or the plugin. Whole-project handoff: `docs/handoff-2026-12-18.md` in the analyst repo.

## Deploy

Vercel builds every branch as a preview and deploys `main` to production.
