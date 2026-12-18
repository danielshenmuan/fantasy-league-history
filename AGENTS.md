<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Where secrets live
Names and places only. Never write a secret value in this repo (it is public), and never commit `.env*` files.
- Local: `.env.local` (gitignored): `YAHOO_CLIENT_ID`, `YAHOO_CLIENT_SECRET`, `YAHOO_REDIRECT_URI` (http://localhost:3000/api/auth/yahoo/callback locally), `YAHOO_DEV_REFRESH_TOKEN`, `SESSION_SECRET` (encrypts the session cookie). Production: Vercel project env vars with the same names.
- Yahoo app: use the approved Fantasy API app whose keys are in Vercel; an older app has no Fantasy access. Refresh tokens are bound to the app that issued them, so switching apps means signing in again.
- Yahoo sign-in is on (`lib/flags.ts` `YAHOO_SIGNIN_ENABLED = true`); set it to false to show the "temporarily unavailable" notice instead.
- The data pipeline's copies (its `.env` and Google Cloud Secret Manager) are listed in the private nba_api repo's `AGENTS.md`.
