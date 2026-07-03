/**
 * One-time PKCE Authorization Code flow to obtain a refresh token.
 * Run once, paste the resulting refresh token into .env.probe.
 *
 * Usage: npm run get-token
 *
 * Opens a local server on port 8888, prints a login URL,
 * waits for the Spotify callback, exchanges the code for tokens,
 * and prints the refresh token to stdout.
 */

import { createServer } from 'http';
import { config as loadEnv } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { computePkceChallenge } from './auth.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_PROBE_PATH = resolve(__dirname, '..', '.env.probe');

if (existsSync(ENV_PROBE_PATH)) {
  loadEnv({ path: ENV_PROBE_PATH });
} else {
  loadEnv();
}

const CLIENT_ID = process.env['SPOTIFY_CLIENT_ID'];
if (!CLIENT_ID) {
  console.error('SPOTIFY_CLIENT_ID must be set in .env.probe');
  process.exit(1);
}

const PORT = 8888;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;

const SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-read-email',
  'user-library-read',
].join(' ');

// Generate PKCE verifier
const array = new Uint8Array(32);
crypto.getRandomValues(array);
const verifier = btoa(String.fromCharCode(...array))
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=/g, '');

const challenge = await computePkceChallenge(verifier);

const state = Math.random().toString(36).slice(2);

const authUrl =
  `https://accounts.spotify.com/authorize` +
  `?client_id=${CLIENT_ID}` +
  `&response_type=code` +
  `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
  `&code_challenge_method=S256` +
  `&code_challenge=${challenge}` +
  `&state=${state}` +
  `&scope=${encodeURIComponent(SCOPES)}`;

console.log('\n[VibeQueue] One-time PKCE login\n');
console.log('Open this URL in your browser:\n');
console.log(authUrl);
console.log('\nWaiting for callback on http://localhost:8888/callback ...\n');

const server = createServer(async (req, res) => {
  if (!req.url?.startsWith('/callback')) {
    res.writeHead(404);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://localhost:${PORT}`);
  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<h2>Authorization failed: ${error}</h2><p>You can close this tab.</p>`);
    console.error(`Authorization error: ${error}`);
    server.close();
    process.exit(1);
  }

  if (!code || returnedState !== state) {
    res.writeHead(400, { 'Content-Type': 'text/html' });
    res.end('<h2>Invalid callback</h2>');
    server.close();
    process.exit(1);
  }

  // Exchange code for tokens
  const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID!,
      code_verifier: verifier,
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text();
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(`<h2>Token exchange failed: ${tokenRes.status}</h2><pre>${body}</pre>`);
    console.error(`Token exchange failed: ${tokenRes.status} ${body}`);
    server.close();
    process.exit(1);
  }

  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    scope: string;
  };

  res.writeHead(200, { 'Content-Type': 'text/html' });
  res.end(`
    <h2>✓ Authorization successful!</h2>
    <p>Refresh token has been saved to <code>.env.probe</code>.</p>
    <p>You can close this tab and return to the terminal.</p>
  `);

  console.log('\n✓ Authorization successful!\n');
  console.log(`Access token:  ${tokens.access_token.slice(0, 20)}...`);
  console.log(`Refresh token: ${tokens.refresh_token}`);
  console.log(`Scopes:        ${tokens.scope}`);

  // Write refresh token to .env.probe
  if (existsSync(ENV_PROBE_PATH)) {
    let content = readFileSync(ENV_PROBE_PATH, 'utf-8');
    if (content.includes('SPOTIFY_REFRESH_TOKEN=')) {
      content = content.replace(/SPOTIFY_REFRESH_TOKEN=.*/, `SPOTIFY_REFRESH_TOKEN=${tokens.refresh_token}`);
    } else {
      content += `\nSPOTIFY_REFRESH_TOKEN=${tokens.refresh_token}\n`;
    }
    writeFileSync(ENV_PROBE_PATH, content);
    console.log('\n✓ SPOTIFY_REFRESH_TOKEN written to .env.probe');
  } else {
    console.log('\n⚠  .env.probe not found. Add this line manually:');
    console.log(`SPOTIFY_REFRESH_TOKEN=${tokens.refresh_token}`);
  }

  console.log('\nRun `npm run probe` to execute the full probe suite.\n');

  server.close();
  process.exit(0);
});

server.listen(PORT, () => {
  // Optionally attempt to open the URL automatically (non-fatal if it fails)
  import('child_process').then(({ exec }) => {
    const cmd = process.platform === 'darwin' ? `open "${authUrl}"` : process.platform === 'win32' ? `start "" "${authUrl}"` : `xdg-open "${authUrl}"`;
    exec(cmd, err => {
      if (err) {
        // Non-fatal — user can open manually
      }
    });
  }).catch(() => { /* ignore */ });
});
