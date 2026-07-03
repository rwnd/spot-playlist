import crypto from 'node:crypto';
import http from 'node:http';
import { URL } from 'node:url';
import { persistEnvValue } from './config.js';

const PORT = 8888;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';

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

function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(crypto.randomBytes(32));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
}

function page(title: string, message: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;background:#121212;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;margin:0}
main{text-align:center;max-width:32rem;padding:2rem}h1{color:#1DB954}</style></head>
<body><main><h1>${title}</h1><p>${message}</p></main></body></html>`;
}

function waitForCallback(expectedState: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', REDIRECT_URI);
      if (url.pathname !== '/callback') {
        res.writeHead(404);
        res.end();
        return;
      }

      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');

      if (error) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(page('Authorization failed', `Spotify returned an error: <code>${error}</code>. Close this tab and try again.`));
        server.close();
        reject(new Error(`Spotify authorization error: ${error}`));
        return;
      }

      if (!code || state !== expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html' });
        res.end(page('State mismatch', 'The callback did not match the expected request. Close this tab and try again.'));
        server.close();
        reject(new Error('Missing code or state mismatch in PKCE callback'));
        return;
      }

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(page('VibeQueue', 'Login complete \u2014 you can close this tab and return to the terminal.'));
      server.close();
      resolve(code);
    });

    server.listen(PORT, () => {
      console.log(`Listening for the Spotify redirect on ${REDIRECT_URI} ...\n`);
    });

    server.on('error', reject);
  });
}

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

async function exchangeCode(clientId: string, code: string, verifier: string): Promise<TokenResponse> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Token exchange failed: HTTP ${res.status} — ${text}`);
  }

  return (await res.json()) as TokenResponse;
}

async function main(): Promise<void> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  if (!clientId) {
    console.error(
      'Missing SPOTIFY_CLIENT_ID. Copy probe/.env.probe.example to probe/.env.probe and fill in your Spotify app credentials first.',
    );
    process.exitCode = 1;
    return;
  }

  const { verifier, challenge } = generatePkcePair();
  const state = base64url(crypto.randomBytes(16));

  const authUrl = new URL(AUTHORIZE_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('scope', SCOPES);
  authUrl.searchParams.set('state', state);

  console.log('VibeQueue Probe \u2014 one-time PKCE login\n');
  console.log('IMPORTANT: in your Spotify app dashboard settings, add this exact Redirect URI first:');
  console.log(`  ${REDIRECT_URI}\n`);
  console.log('Then open this URL in a browser and approve access:\n');
  console.log(authUrl.toString());
  console.log('');

  const code = await waitForCallback(state);
  console.log('\nReceived authorization code, exchanging for tokens...');

  const tokens = await exchangeCode(clientId, code, verifier);
  persistEnvValue('SPOTIFY_REFRESH_TOKEN', tokens.refresh_token);

  console.log('\nSaved SPOTIFY_REFRESH_TOKEN to .env.probe.');
  console.log(`Granted scopes: ${tokens.scope}`);
  console.log('\nYou can now run: npm run probe --workspace=probe');
}

main().catch((err) => {
  console.error('\nget-token failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
