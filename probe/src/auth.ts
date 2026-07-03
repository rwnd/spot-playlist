import type { ProbeConfig } from './config.js';
import { httpRequest, type HttpResult } from './http.js';

export const TOKEN_URL = 'https://accounts.spotify.com/api/token';

/** Flow A — Client Credentials. No user context; used for catalog-only probes. */
export async function fetchClientCredentialsToken(config: ProbeConfig): Promise<HttpResult> {
  return httpRequest(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Authorization: 'Basic ' + Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64'),
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
}

/**
 * Flow B — refreshes a user access token from the stored PKCE refresh token.
 * PKCE is a public-client flow: per Spotify's docs, the refresh exchange is
 * unauthenticated (no client secret / Basic header), just client_id in the body.
 */
export async function fetchUserTokenFromRefreshToken(config: ProbeConfig): Promise<HttpResult | null> {
  if (!config.refreshToken) return null;
  return httpRequest(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: config.refreshToken,
      client_id: config.clientId,
    }),
  });
}

export interface AcquiredTokens {
  clientToken: string | null;
  userToken: string | null;
  ccHttp: HttpResult;
  refreshHttp: HttpResult | null;
}

/** Called once at startup so every probe category shares working tokens without refetching them per-probe. */
export async function acquireTokens(config: ProbeConfig): Promise<AcquiredTokens> {
  const ccHttp = await fetchClientCredentialsToken(config);
  const clientToken = ccHttp.ok ? ((ccHttp.body as { access_token?: string })?.access_token ?? null) : null;

  const refreshHttp = await fetchUserTokenFromRefreshToken(config);
  const userToken = refreshHttp?.ok
    ? ((refreshHttp.body as { access_token?: string })?.access_token ?? null)
    : null;

  return { clientToken, userToken, ccHttp, refreshHttp };
}
