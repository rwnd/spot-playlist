import { createHash, randomBytes } from 'node:crypto';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { URL } from 'node:url';
import { SPOTIFY_ACCOUNTS_BASE_URL } from './http.js';
import type { ProbeConfig } from './types.js';

export const PKCE_SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-read-email',
  'user-library-read',
];

export interface TokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
  error_description?: string;
}

export interface TokenExchangeResult {
  httpStatus: number | null;
  latencyMs: number;
  body: TokenResponse;
}

export async function getClientCredentialsToken(config: ProbeConfig): Promise<TokenExchangeResult> {
  const start = Date.now();
  if (!config.clientId || !config.clientSecret) {
    return {
      httpStatus: null,
      latencyMs: Date.now() - start,
      body: {
        error: 'missing_credentials',
        error_description: 'SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are required.',
      },
    };
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE_URL}/api/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  return {
    httpStatus: res.status,
    latencyMs: Date.now() - start,
    body: (await res.json()) as TokenResponse,
  };
}

export async function refreshUserToken(config: ProbeConfig): Promise<TokenExchangeResult> {
  const start = Date.now();
  if (!config.clientId || !config.refreshToken) {
    return {
      httpStatus: null,
      latencyMs: Date.now() - start,
      body: {
        error: 'missing_refresh_token',
        error_description: 'SPOTIFY_CLIENT_ID and SPOTIFY_REFRESH_TOKEN are required for user probes.',
      },
    };
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: config.refreshToken,
    client_id: config.clientId,
  });

  if (config.clientSecret) {
    body.set('client_secret', config.clientSecret);
  }

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE_URL}/api/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  return {
    httpStatus: res.status,
    latencyMs: Date.now() - start,
    body: (await res.json()) as TokenResponse,
  };
}

export async function writeEnvValue(envPath: string, key: string, value: string): Promise<void> {
  let current = '';
  try {
    current = await readFile(envPath, 'utf8');
  } catch {
    await appendFile(envPath, '');
  }

  const lines = current.split(/\r?\n/);
  const index = lines.findIndex((line) => line.startsWith(`${key}=`));
  if (index >= 0) {
    lines[index] = `${key}=${value}`;
  } else {
    if (lines.length > 0 && lines[lines.length - 1] !== '') {
      lines.push('');
    }
    lines.push(`${key}=${value}`);
  }

  await writeFile(envPath, `${lines.join('\n').replace(/\n+$/, '')}\n`);
}

export async function runInteractivePkce(config: ProbeConfig, port = 4879): Promise<string> {
  if (!config.clientId) {
    throw new Error('SPOTIFY_CLIENT_ID is required.');
  }

  const verifier = base64Url(randomBytes(64));
  const challenge = base64Url(createHash('sha256').update(verifier).digest());
  const state = base64Url(randomBytes(16));
  const redirectUri = `http://127.0.0.1:${port}/callback`;

  const authUrl = new URL(`${SPOTIFY_ACCOUNTS_BASE_URL}/authorize`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('scope', PKCE_SCOPES.join(' '));
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('code_challenge', challenge);

  console.log(`Open this URL in your browser:\n\n${authUrl.toString()}\n`);
  console.log(`Spotify redirect URI to register: ${redirectUri}`);

  const code = await waitForCallback(port, state);
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: config.clientId,
    code_verifier: verifier,
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE_URL}/api/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  const token = (await res.json()) as TokenResponse;

  if (!res.ok || !token.refresh_token) {
    throw new Error(`Failed to exchange PKCE code: ${JSON.stringify(token)}`);
  }

  await writeEnvValue(config.envPath, 'SPOTIFY_REFRESH_TOKEN', token.refresh_token);
  return token.refresh_token;
}

function waitForCallback(port: number, expectedState: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
        if (url.pathname !== '/callback') {
          res.writeHead(404);
          res.end('Not found');
          return;
        }

        const state = url.searchParams.get('state');
        const code = url.searchParams.get('code');
        const error = url.searchParams.get('error');

        if (error) {
          throw new Error(error);
        }

        if (!code || state !== expectedState) {
          throw new Error('Missing code or state mismatch.');
        }

        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<h1>VibeQueue token captured</h1><p>You can close this tab.</p>');
        server.close();
        resolve(code);
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'text/plain' });
        res.end(String(error));
        server.close();
        reject(error);
      }
    });

    server.listen(port, '127.0.0.1');
  });
}

function base64Url(input: Buffer): string {
  return input.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}
