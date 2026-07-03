import { createServer } from 'node:http';
import { exec } from 'node:child_process';
import { loadProbeConfig, generatePkcePair, PKCE_SCOPES, getEnvProbePath } from './auth.js';
import { SPOTIFY_TOKEN_URL } from './types.js';

const REDIRECT_URI = 'http://127.0.0.1:8888/callback';
const PORT = 8888;

function openBrowser(url: string): void {
  const cmd =
    process.platform === 'darwin'
      ? `open "${url}"`
      : process.platform === 'win32'
        ? `start "" "${url}"`
        : `xdg-open "${url}"`;
  exec(cmd, () => {
    // Browser may not be available in headless environments — URL is printed regardless
  });
}

async function exchangeCode(
  code: string,
  verifier: string,
  clientId: string,
  clientSecret: string,
): Promise<{ access_token: string; refresh_token: string }> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    }),
  });

  const body = await res.json();
  if (!res.ok) {
    throw new Error(`Token exchange failed (${res.status}): ${JSON.stringify(body)}`);
  }
  return body as { access_token: string; refresh_token: string };
}

async function main(): Promise<void> {
  const config = loadProbeConfig();

  if (!config.clientId || !config.clientSecret) {
    console.error('Error: Set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.probe');
    console.error(`Copy probe/.env.probe.example → probe/.env.probe and fill in credentials.`);
    process.exit(1);
  }

  const { verifier, challenge } = generatePkcePair();
  const state = Math.random().toString(36).slice(2);

  const authUrl = new URL('https://accounts.spotify.com/authorize');
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('scope', PKCE_SCOPES);
  authUrl.searchParams.set('state', state);

  console.log('\n[VibeQueue] Spotify PKCE Token Setup\n');
  console.log('1. A browser window will open (or visit the URL below)');
  console.log('2. Log in and authorize the app');
  console.log('3. You will be redirected back — the refresh token prints here\n');
  console.log(`Authorize URL:\n${authUrl.toString()}\n`);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`);

    if (url.pathname !== '/callback') {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const code = url.searchParams.get('code');
    const returnedState = url.searchParams.get('state');
    const error = url.searchParams.get('error');

    if (error) {
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end(`<h1>Authorization failed</h1><p>${error}</p>`);
      console.error(`Authorization error: ${error}`);
      server.close();
      process.exit(1);
      return;
    }

    if (!code || returnedState !== state) {
      res.writeHead(400, { 'Content-Type': 'text/html' });
      res.end('<h1>Invalid callback</h1>');
      return;
    }

    try {
      const tokens = await exchangeCode(code, verifier, config.clientId, config.clientSecret);

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(
        '<h1>Success!</h1><p>You can close this window and return to the terminal.</p>',
      );

      console.log('\n── Refresh Token ──────────────────────────────\n');
      console.log(tokens.refresh_token);
      console.log('\n── Next Steps ─────────────────────────────────\n');
      console.log(`Add this to ${getEnvProbePath()}:`);
      console.log(`\nSPOTIFY_REFRESH_TOKEN=${tokens.refresh_token}\n`);
      console.log('Then run: npm run probe\n');

      server.close();
      process.exit(0);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/html' });
      res.end(`<h1>Token exchange failed</h1><pre>${String(err)}</pre>`);
      console.error(String(err));
      server.close();
      process.exit(1);
    }
  });

  server.listen(PORT, '127.0.0.1', () => {
    openBrowser(authUrl.toString());
    console.log(`Listening on http://127.0.0.1:${PORT}/callback ...`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
