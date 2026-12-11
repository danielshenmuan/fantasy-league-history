<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Where secrets live
- Local: `.env.local` (gitignored): `YAHOO_CLIENT_ID`, `YAHOO_CLIENT_SECRET`, `YAHOO_REDIRECT_URI` (http://localhost:3000/api/auth/yahoo/callback locally), `YAHOO_DEV_REFRESH_TOKEN`. Production: Vercel project env vars with the same names.
- Yahoo app: the approved Fantasy API app is **JXCtdH0l** (decode the base64 Client ID; it shows `ai=<App ID>`). The old app W7fj9Oz2 has no Fantasy access. Refresh tokens are bound to the app that issued them, so switching apps means signing in again.
- `lib/flags.ts` `YAHOO_SIGNIN_ENABLED` hides Yahoo sign-in until the new app's keys are in Vercel.
- The data pipeline's copies (nba_api `.env`, Secret Manager in GCP project `fantasy-survivor-app`) are listed in nba_api `AGENTS.md`.
