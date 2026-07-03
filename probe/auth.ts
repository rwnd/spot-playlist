import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import type { ProbeConfig } from './types.js';
import { SPOTIFY_TOKEN_URL } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_PROBE_PATH = resolve(__dirname, '.env.probe');

export function loadProbeConfig(): ProbeConfig {
  if (existsSync(ENV_PROBE_PATH)) {
    loadDotenv({ path: ENV_PROBE_PATH });
  } else {
    loadDotenv({ path: resolve(__dirname, '.env.probe.example') });
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID ?? '';
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET ?? '';

  if (!clientId || !clientSecret) {
    console.warn(
      'Warning: SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are required. Copy .env.probe.example to .env.probe and fill in credentials.',
    );
  }

  return {
    clientId,
    clientSecret,
    refreshToken: process.env.SPOTIFY_REFRESH_TOKEN || null,
    testPlaylistId: process.env.TEST_PLAYLIST_ID || null,
    probeTrackId: process.env.PROBE_TRACK_ID ?? '4u7EnebtmKWzUH433cf5Qv',
    probeTrackIsrc: process.env.PROBE_TRACK_ISRC ?? 'GBUM71029604',
    probeArtistId: process.env.PROBE_ARTIST_ID ?? '1dfeR4HaWDbWqFHLkxsg1d',
    probePublicPlaylistId:
      process.env.PROBE_PUBLIC_PLAYLIST_ID ?? '37i9dQZF1DXcBWIGoYBM5M',
  };
}

export function maskClientId(clientId: string): string {
  if (clientId.length <= 8) return '****';
  return `${clientId.slice(0, 4)}...${clientId.slice(-4)}`;
}

export async function getClientCredentialsToken(
  clientId: string,
  clientSecret: string,
): Promise<{ accessToken: string; httpStatus: number; errorBody: unknown }> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    return { accessToken: '', httpStatus: res.status, errorBody: body };
  }

  return {
    accessToken: (body as { access_token?: string }).access_token ?? '',
    httpStatus: res.status,
    errorBody: null,
  };
}

export async function refreshUserToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string,
): Promise<{ accessToken: string; httpStatus: number; errorBody: unknown }> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');

  const res = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    }),
  });

  const body = await res.json().catch(() => null);

  if (!res.ok) {
    return { accessToken: '', httpStatus: res.status, errorBody: body };
  }

  return {
    accessToken: (body as { access_token?: string }).access_token ?? '',
    httpStatus: res.status,
    errorBody: null,
  };
}

export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

export const PKCE_SCOPES = [
  'playlist-read-private',
  'playlist-read-collaborative',
  'playlist-modify-public',
  'playlist-modify-private',
  'user-read-private',
  'user-read-email',
  'user-library-read',
].join(' ');

export function writeTestPlaylistId(playlistId: string): void {
  let content = '';
  if (existsSync(ENV_PROBE_PATH)) {
    content = readFileSync(ENV_PROBE_PATH, 'utf-8');
  } else if (existsSync(resolve(__dirname, '.env.probe.example'))) {
    content = readFileSync(resolve(__dirname, '.env.probe.example'), 'utf-8');
  }

  if (content.includes('TEST_PLAYLIST_ID=')) {
    content = content.replace(/TEST_PLAYLIST_ID=.*/m, `TEST_PLAYLIST_ID=${playlistId}`);
  } else {
    content += `\nTEST_PLAYLIST_ID=${playlistId}\n`;
  }

  writeFileSync(ENV_PROBE_PATH, content, 'utf-8');
  process.env.TEST_PLAYLIST_ID = playlistId;
}

export function getEnvProbePath(): string {
  return ENV_PROBE_PATH;
}
