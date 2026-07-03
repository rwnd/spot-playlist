import { ACCOUNTS_BASE } from './http.js';
import type { ProbeConfig } from './types.js';

export interface TokenOutcome {
  token: string | null;
  httpStatus: number | null;
  latencyMs: number;
  body: unknown;
  error: string | null;
}

async function tokenRequest(params: URLSearchParams, basicAuth?: string): Promise<TokenOutcome> {
  const start = Date.now();
  try {
    const res = await fetch(`${ACCOUNTS_BASE}/api/token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(basicAuth ? { Authorization: `Basic ${basicAuth}` } : {}),
      },
      body: params.toString(),
    });
    const body: unknown = await res.json().catch(() => null);
    const token =
      res.ok && body !== null && typeof body === 'object' && 'access_token' in body
        ? String((body as Record<string, unknown>).access_token)
        : null;
    return { token, httpStatus: res.status, latencyMs: Date.now() - start, body, error: null };
  } catch (err) {
    return { token: null, httpStatus: null, latencyMs: Date.now() - start, body: null, error: String(err) };
  }
}

/** Flow A — Client Credentials. App-only token: catalog search + metadata. */
export async function getClientCredentialsToken(cfg: ProbeConfig): Promise<TokenOutcome> {
  const basic = Buffer.from(`${cfg.clientId}:${cfg.clientSecret}`).toString('base64');
  return tokenRequest(new URLSearchParams({ grant_type: 'client_credentials' }), basic);
}

/**
 * Flow B — refresh an access token from a stored PKCE refresh token.
 * The initial refresh token is obtained interactively via get-token.ts.
 */
export async function refreshUserToken(cfg: ProbeConfig): Promise<TokenOutcome> {
  if (!cfg.refreshToken) {
    return { token: null, httpStatus: null, latencyMs: 0, body: null, error: 'No SPOTIFY_REFRESH_TOKEN configured' };
  }
  return tokenRequest(
    new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: cfg.refreshToken,
      client_id: cfg.clientId,
    }),
  );
}
