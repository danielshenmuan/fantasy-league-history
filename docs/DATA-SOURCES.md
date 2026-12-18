# Data sources

Where every number on the site comes from, and the rules each source comes with.

## Yahoo Fantasy API (signed-in users only)

Read **live, per request, with the visitor's own Yahoo sign-in** (app `JXCtdH0l`, live since 2026-12-12).
All reads go through one module, [`lib/yahoo/reader.ts`](../lib/yahoo/reader.ts), on top of
[`lib/yahoo/client.ts`](../lib/yahoo/client.ts).

| Page | Yahoo reads | Route |
|---|---|---|
| League History (`/league/{key}`) | league metadata, standings and scoreboards for each season in the renewal chain, stat categories | `GET /api/leagues/{key}` ([`lib/yahoo/history.ts`](../lib/yahoo/history.ts)) |
| Manager page | the manager's team rosters with season stats, best player per season | `POST /api/leagues/{key}/manager/{guid}/stats` |
| Team Health Check, "Pick your team from Yahoo" | user's NBA teams and leagues; league settings (teams, roster slots); today's roster with IL slots and status | `GET /api/yahoo/teams`, `GET /api/yahoo/team?team_key=` |
| Waivers (`/waiver`) | 25 best available players in the user's league by Yahoo actual rank (last week, last month or season), with status, % rostered and its weekly change, waiver flag | `GET /api/yahoo/free-agents?league_key=&window=` |

The reader also has `readAllRosters`, `readPlayers`, `readStandings`, `readScoreboard`,
`readTransactions`, `readDraftResults` and `readGameWeeks` for upcoming pages and the plugin connector.
The API has no news text, no expected return dates and no projections.

### Managers across seasons

Yahoo now sends the guid `--hidden--` for every manager, and older seasons hide the nickname too. League History keys a manager by the real guid when Yahoo sends one, else by Yahoo nickname, else by the team key for that season only (WEB-10). Two teams in one season never share a key. A season with hidden managers links a team to a known manager by its uploaded logo (Yahoo's stock logos never count), then by exact team name, nearest season first (WEB-12). These links are a best guess: a league owner can't yet confirm or split them (WEB-14).

All-time numbers (leaderboard, trophy case, team page) count finished seasons only (Yahoo's `is_finished`). Head-to-head counts completed matchups only, playoffs included and consolation games left out, and a tie only when Yahoo says `is_tied`.

### Rules (Yahoo API agreement; plan approved by Daniel 2026-12-12)

- **No storing or caching.** No server cache, no database, no `localStorage`/`sessionStorage`. Responses
  carry `Cache-Control: private, no-store`. The browser tab keeps the league it loaded in memory only.
  The only league on disk is the made-up demo league (`fixtures/league-428.l.12345.json`).
- **Shown only in this site.** No Yahoo numbers in social posts or public files.
- **No full-league stat dumps.** Pages show the user's own team, standings, and short ranked lists
  (names, status, rank, % rostered), not every player's stat line.
- **Never feed Yahoo data into rankings, weights or backtests.**
- **Attribution:** every page's footer says "Fantasy data provided by Yahoo Fantasy" with a link
  ([`app/components/YahooAttribution.tsx`](../app/components/YahooAttribution.tsx)).
- **Rate limits:** at most 1 call per second per user; HTTP 999, 429 and 5xx back off 2 s, 4 s, 8 s
  (or `Retry-After`) and retry.
- **Personal data:** managers' email addresses are removed the moment a response is parsed
  (`stripPersonalFields`), and response bodies are never logged.
- **Visitors always use their own sign-in.** The local-dev refresh token (`YAHOO_DEV_REFRESH_TOKEN`)
  is ignored in production.
- **Status codes:** O = out, INJ/IL = injured list; any other code (Q, GTD, DTD, new ones) is treated
  as questionable.

Yahoo can end access at any time; the Health Check still works by pasting a roster.

### Sign-in and secrets

OAuth scope `fspt-r`. Tokens live only in an AES-GCM encrypted, HTTP-only cookie (30 days); a one-time
nonce cookie guards the sign-in round trip. Server settings (never committed): `YAHOO_CLIENT_ID`,
`YAHOO_CLIENT_SECRET`, `YAHOO_REDIRECT_URI`, `SESSION_SECRET` in `.env.local` locally and in Vercel's
Production environment. The production callback is
`https://fantasy-league-history-sable.vercel.app/api/auth/yahoo/callback`, also set on the Yahoo app page.

### Plugin sign-in (the site swaps the code; Daniel chose this Dec 13)

The Fantasy Analyst plugin reads Yahoo with each user's own token, but never holds our client secret:

1. `GET /api/plugin/yahoo/start` sends the user to Yahoo (same app, same production callback,
   `state=plugin.<nonce>` checked against a 10-minute cookie).
2. The callback sees the `plugin.` state, creates **no** site session, and shows the one-time code with a
   Copy button to paste into Claude.
3. `POST /api/plugin/yahoo/token` `{ "code" }` and `POST /api/plugin/yahoo/refresh` `{ "refresh_token" }`
   swap with Yahoo and return `{ access_token, refresh_token, expires_in }`. Yahoo's error status is passed
   through (`invalid_grant` becomes 401). Nothing is stored, no bodies or tokens are logged, responses are
   `no-store`, and each server instance allows 20 token / 60 refresh calls per IP per minute.

### Hosted connector for AI chats (WEB-28, analyst #144; plan approved by Daniel 2026-12-18)

`/api/mcp` serves the analyst engine's Yahoo read tools (`lib/engine/yahoo`, synced by `scripts/sync-engine.sh`) to ChatGPT and
claude.ai on the web over MCP (streamable HTTP, stateless). Setup page: `/connect`.

- Sign-in is OAuth 2.1 with PKCE and dynamic registration, this site as the authorization server
  (`/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource[/api/mcp]`, `/api/mcp/oauth/{register,authorize,token}`).
  `authorize` sends the user to Yahoo with `state=mcp.<sealed flow>` on the same production callback, checked against the same
  10-minute nonce cookie; the callback swaps Yahoo's code and returns to the AI app with our code.
- **Nothing is stored.** Client ids, the flow, our code and both tokens are sealed values (`lib/mcp/seal.ts`, AES-256-GCM, key
  derived from `SESSION_SECRET` with its own HKDF label; the kind is authenticated, so one kind never opens as another). The access
  token carries the user's Yahoo access token and ends a minute before it; the refresh token carries Yahoo's refresh token (180 days).
  Rotating `SESSION_SECRET` disconnects every AI chat (they reconnect with one sign-in).
- A code can be replayed within its 5 minutes only with the app's PKCE verifier. Status alerts are not offered (they keep state).
- Same rules as the plugin: analysis runs in code, every answer carries the attribution, Yahoo data only goes to the user's own chat.

## Nightly player data (not Yahoo)

The Team Health Check scores rosters with the analyst engine (pinned copy in `lib/engine`, see
`lib/engine/ENGINE.md`) against the public nightly `snapshot.json` from the nba_api pipeline
(`gs://fantasy-survivors-analyst-data`), built from NBA stats, not from Yahoo.
