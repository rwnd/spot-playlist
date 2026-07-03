import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProbeConfig } from './types.js';

const PROBE_DIR = dirname(fileURLToPath(import.meta.url));
const ENV_FILE = join(PROBE_DIR, '.env.probe');

// Stable, popular catalog items used as fixtures (RFC-001 §7)
const DEFAULTS = {
  PROBE_TRACK_ID: '4u7EnebtmKWzUH433cf5Qv', // Bohemian Rhapsody — Queen
  PROBE_TRACK_ID_2: '3n3Ppam7vgaVa1iaRUc9Lp', // Mr. Brightside — The Killers (second URI for playlist writes)
  PROBE_TRACK_ISRC: 'GBUM71029604',
  PROBE_ARTIST_ID: '1dfeR4HaWDbWqFHLkxsg1d', // Queen
  PROBE_PUBLIC_PLAYLIST_ID: '37i9dQZF1DXcBWIGoYBM5M', // Today's Top Hits (owned by Spotify)
  SPOTIFY_REDIRECT_URI: 'http://127.0.0.1:8899/callback',
} as const;

/**
 * Minimal .env parser — no dotenv dependency (RFC-001 §6.1: zero prod deps).
 * Supports KEY=VALUE lines, `#` comments, and single/double-quoted values.
 */
function parseEnvFile(contents: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of contents.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // strip inline comments only for unquoted values
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0]!;
      const end = value.indexOf(quote, 1);
      value = end === -1 ? value.slice(1) : value.slice(1, end);
    } else {
      const hash = value.indexOf(' #');
      if (hash !== -1) value = value.slice(0, hash).trim();
    }
    out[key] = value;
  }
  return out;
}

export function loadConfig(): ProbeConfig {
  if (existsSync(ENV_FILE)) {
    const fileVars = parseEnvFile(readFileSync(ENV_FILE, 'utf8'));
    // real environment variables (e.g. CI secrets) take precedence over the file
    for (const [k, v] of Object.entries(fileVars)) {
      if (process.env[k] === undefined || process.env[k] === '') process.env[k] = v;
    }
  }

  const env = (key: string): string | null => {
    const v = process.env[key];
    return v && v.trim() !== '' ? v.trim() : null;
  };

  const clientId = env('SPOTIFY_CLIENT_ID');
  const clientSecret = env('SPOTIFY_CLIENT_SECRET');
  if (!clientId || !clientSecret) {
    console.error(
      'Missing SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.\n' +
        `Copy .env.probe.example to ${ENV_FILE} and fill in your app credentials\n` +
        '(create an app at https://developer.spotify.com/dashboard if you have not).',
    );
    process.exit(2);
  }

  return {
    clientId,
    clientSecret,
    refreshToken: env('SPOTIFY_REFRESH_TOKEN'),
    redirectUri: env('SPOTIFY_REDIRECT_URI') ?? DEFAULTS.SPOTIFY_REDIRECT_URI,
    testPlaylistId: env('TEST_PLAYLIST_ID'),
    probeTrackId: env('PROBE_TRACK_ID') ?? DEFAULTS.PROBE_TRACK_ID,
    probeTrackId2: env('PROBE_TRACK_ID_2') ?? DEFAULTS.PROBE_TRACK_ID_2,
    probeTrackIsrc: env('PROBE_TRACK_ISRC') ?? DEFAULTS.PROBE_TRACK_ISRC,
    probeArtistId: env('PROBE_ARTIST_ID') ?? DEFAULTS.PROBE_ARTIST_ID,
    probePublicPlaylistId: env('PROBE_PUBLIC_PLAYLIST_ID') ?? DEFAULTS.PROBE_PUBLIC_PLAYLIST_ID,
    envFilePath: ENV_FILE,
  };
}

/**
 * Persist a key back into .env.probe (used to auto-populate TEST_PLAYLIST_ID
 * after the probe creates the test playlist on first run — RFC-001 §6.5).
 */
export function persistEnvValue(filePath: string, key: string, value: string): void {
  let contents = existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
  const line = `${key}=${value}`;
  const re = new RegExp(`^${key}=.*$`, 'm');
  if (re.test(contents)) {
    contents = contents.replace(re, line);
  } else {
    if (contents.length > 0 && !contents.endsWith('\n')) contents += '\n';
    contents += line + '\n';
  }
  writeFileSync(filePath, contents);
}
