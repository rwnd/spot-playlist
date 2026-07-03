#!/usr/bin/env node
/**
 * One-time interactive PKCE login to obtain the SPOTIFY_REFRESH_TOKEN used by
 * the probe's Flow B tests (RFC-001 §7).
 *
 * Usage:
 *   1. In your Spotify app settings (developer.spotify.com/dashboard), add
 *      the redirect URI printed below (default http://127.0.0.1:8899/callback).
 *   2. npm run get-token
 *   3. Open the printed URL in a browser, log in, approve the scopes.
 *   4. The refresh token is printed and written to .env.probe automatically.
 *
 * Refresh tokens do not expire unless revoked — run this once and forget it.
 */
import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { loadConfig, persistEnvValue } from './config.js';
import { ACCOUNTS_BASE } from './http.js';

// RFC-001 §4 — required scopes for Flow B
const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-read-email',
  'user-library-read',
].join(' ');

function base64url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function main(): Promise<void> {
  const cfg = loadConfig();
  const redirect = new URL(cfg.redirectUri);
  const port = Number(redirect.port || 80);

  const verifier = base64url(randomBytes(64));
  const challenge = base64url(createHash('sha256').update(verifier).digest());
  const state = base64url(randomBytes(16));

  const authUrl = new URL(`${ACCOUNTS_BASE}/authorize`);
  authUrl.search = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    redirect_uri: cfg.redirectUri,
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  }).toString();

  const code = await new Promise<string>((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? '/', cfg.redirectUri);
      if (url.pathname !== redirect.pathname) {
        res.writeHead(404).end();
        return;
      }
      const err = url.searchParams.get('error');
      const returnedState = url.searchParams.get('state');
      const authCode = url.searchParams.get('code');

      if (err || returnedState !== state || !authCode) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end('<h2>Login failed — check the terminal.</h2>');
        server.close();
        reject(new Error(err ?? 'state mismatch or missing code'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<h2>VibeQueue probe authorized \u2713</h2><p>You can close this tab and return to the terminal.</p>');
      server.close();
      resolve(authCode);
    });
    server.listen(port, () => {
      console.log(`Listening on ${cfg.redirectUri}\n`);
      console.log('Open this URL in your browser and approve access:\n');
      console.log(`  ${authUrl.toString()}\n`);
    });
    server.on('error', reject);
  });

  console.log('Authorization code received — exchanging for tokens...');

  const res = await fetch(`${ACCOUNTS_BASE}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
      client_id: cfg.clientId,
      code_verifier: verifier,
    }).toString(),
  });
  const body = (await res.json()) as { refresh_token?: string; error?: string; error_description?: string };

  if (!res.ok || !body.refresh_token) {
    console.error(`Token exchange failed (HTTP ${res.status}): ${JSON.stringify(body)}`);
    process.exit(1);
  }

  persistEnvValue(cfg.envFilePath, 'SPOTIFY_REFRESH_TOKEN', body.refresh_token);
  console.log('\nRefresh token obtained and written to .env.probe as SPOTIFY_REFRESH_TOKEN.');
  console.log('You will not need to do this again unless you revoke the app\u2019s access.');
  console.log('\nNext: npm run probe');
}

main().catch((err) => {
  console.error('get-token failed:', err);
  process.exit(1);
});
