import 'dotenv/config';

const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';

export interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

/**
 * Fetches an access token using the Client Credentials flow.
 * Does not require user authorization. Suitable for catalog search and
 * public metadata endpoints only.
 */
export async function getClientCredentialsToken(
  clientId: string,
  clientSecret: string,
): Promise<TokenResponse> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Client credentials token failed: ${res.status} ${body}`);
  }

  return res.json() as Promise<TokenResponse>;
}

/**
 * Exchanges a refresh token for a new access token using the Authorization Code flow.
 * Requires a refresh token obtained via the interactive PKCE login (get-token.ts).
 */
export async function refreshAccessToken(
  clientId: string,
  refreshToken: string,
): Promise<TokenResponse> {
  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Token refresh failed: ${res.status} ${body}`);
  }

  return res.json() as Promise<TokenResponse>;
}

/**
 * Builds a PKCE code verifier and challenge for the Authorization Code flow.
 */
export function generatePkce(): { verifier: string; challenge: string } {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  const verifier = btoa(String.fromCharCode(...array))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');

  // Node 20+ has SubtleCrypto built in
  return { verifier, challenge: '' }; // challenge computed async — see get-token.ts
}

export async function computePkceChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}
