import { YahooClient } from "./client";

/**
 * Local-development client that uses a refresh token from .env.local.
 * Never used in production: there, every request must use the signed-in
 * visitor's own Yahoo session, never the site owner's token.
 */
export function getDevYahooClient(): YahooClient | null {
  if (process.env.NODE_ENV === "production") return null;
  const clientId = process.env.YAHOO_CLIENT_ID;
  const clientSecret = process.env.YAHOO_CLIENT_SECRET;
  const refreshToken = process.env.YAHOO_DEV_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) return null;
  return new YahooClient({
    clientId,
    clientSecret,
    tokens: {
      access_token: "",
      refresh_token: refreshToken,
      expires_at: 0,
    },
  });
}
