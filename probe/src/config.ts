import { config as loadDotenv } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProbeCategory } from './types.js';
import { ALL_CATEGORIES } from './types.js';

/** Resolved regardless of the caller's cwd — always `<repo>/probe`. */
export const PROBE_ROOT = path.resolve(fileURLToPath(import.meta.url), '../..');
export const ENV_PATH = path.join(PROBE_ROOT, '.env.probe');
export const RESULTS_DIR = path.join(PROBE_ROOT, 'results');
export const LATEST_REPORT_PATH = path.join(PROBE_ROOT, 'probe-report.json');

loadDotenv({ path: ENV_PATH });

export interface ProbeConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string | null;
  testPlaylistId: string | null;
  probeTrackId: string;
  probeTrackId2: string;
  probeTrackIsrc: string;
  probeArtistId: string;
  probePublicPlaylistId: string;
  headless: boolean;
  only: ProbeCategory[] | null;
  skip: ProbeCategory[] | null;
}

function parseCategoryList(raw: string | undefined): ProbeCategory[] | null {
  if (!raw) return null;
  const values = raw
    .split(',')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  const invalid = values.filter((v) => !ALL_CATEGORIES.includes(v as ProbeCategory));
  if (invalid.length > 0) {
    throw new Error(
      `Unknown probe categor${invalid.length === 1 ? 'y' : 'ies'}: ${invalid.join(', ')}. Valid categories: ${ALL_CATEGORIES.join(', ')}`,
    );
  }
  return values as ProbeCategory[];
}

export function loadConfig(argv: string[]): ProbeConfig {
  const flags = new Map<string, string>();
  let headless = false;
  for (const arg of argv) {
    if (arg === '--headless') {
      headless = true;
    } else if (arg.startsWith('--only=')) {
      flags.set('only', arg.slice('--only='.length));
    } else if (arg.startsWith('--skip=')) {
      flags.set('skip', arg.slice('--skip='.length));
    }
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID ?? '';
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET ?? '';

  if (!clientId || !clientSecret) {
    throw new Error(
      `Missing SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.\n` +
        `Copy ${path.relative(process.cwd(), PROBE_ROOT + '/.env.probe.example')} to .env.probe and fill in your Spotify app credentials\n` +
        `(create an app at https://developer.spotify.com/dashboard).`,
    );
  }

  return {
    clientId,
    clientSecret,
    refreshToken: process.env.SPOTIFY_REFRESH_TOKEN || null,
    testPlaylistId: process.env.TEST_PLAYLIST_ID || null,
    probeTrackId: process.env.PROBE_TRACK_ID || '4u7EnebtmKWzUH433cf5Qv',
    probeTrackId2: process.env.PROBE_TRACK_ID_2 || '7qiZfU4dY1lWllzX7mPBI3',
    probeTrackIsrc: process.env.PROBE_TRACK_ISRC || 'GBUM71029604',
    probeArtistId: process.env.PROBE_ARTIST_ID || '1dfeR4HaWDbWqFHLkxsg1d',
    probePublicPlaylistId: process.env.PROBE_PUBLIC_PLAYLIST_ID || '37i9dQZF1DXcBWIGoYBM5M',
    headless,
    only: parseCategoryList(flags.get('only')),
    skip: parseCategoryList(flags.get('skip')),
  };
}

/**
 * Persists (or updates) a single KEY=value line in .env.probe and mirrors it
 * into process.env so the current run picks it up immediately. Used to save
 * the refresh token after PKCE login and the test playlist id after creation.
 */
export function persistEnvValue(key: string, value: string): void {
  let contents = '';
  if (fs.existsSync(ENV_PATH)) {
    contents = fs.readFileSync(ENV_PATH, 'utf-8');
  } else if (fs.existsSync(path.join(PROBE_ROOT, '.env.probe.example'))) {
    contents = fs.readFileSync(path.join(PROBE_ROOT, '.env.probe.example'), 'utf-8');
  }

  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, 'm');

  if (pattern.test(contents)) {
    contents = contents.replace(pattern, line);
  } else {
    contents = contents.trimEnd() + (contents.trim() ? '\n' : '') + line + '\n';
  }

  fs.writeFileSync(ENV_PATH, contents, 'utf-8');
  process.env[key] = value;
}

export function shouldRunCategory(category: ProbeCategory, config: ProbeConfig): boolean {
  if (config.only) return config.only.includes(category);
  if (config.skip) return !config.skip.includes(category);
  return true;
}
