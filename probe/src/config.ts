import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import dotenv from 'dotenv';
import type { CliOptions, ProbeConfig, ProbeSection } from './types.js';

const sections = new Set<ProbeSection>([
  'AUTH',
  'SEARCH',
  'TRACKS',
  'ARTISTS',
  'RECOMMENDATIONS',
  'PLAYLISTS',
  'LIBRARY',
  'BROWSE',
]);

export function parseCliOptions(argv: string[]): CliOptions {
  const options: CliOptions = {
    headless: false,
    only: null,
    skip: new Set<ProbeSection>(),
  };

  for (const arg of argv) {
    if (arg === '--headless') {
      options.headless = true;
      continue;
    }

    if (arg.startsWith('--only=')) {
      options.only = parseSectionList(arg.slice('--only='.length));
      continue;
    }

    if (arg.startsWith('--skip=')) {
      options.skip = parseSectionList(arg.slice('--skip='.length));
    }
  }

  return options;
}

export function shouldRunSection(section: ProbeSection, options: CliOptions): boolean {
  if (options.only && !options.only.has(section)) {
    return false;
  }

  return !options.skip.has(section);
}

export async function loadConfig(): Promise<ProbeConfig> {
  const packageRoot = process.cwd();
  const envPath = resolve(packageRoot, '.env.probe');
  const rootEnvPath = resolve(packageRoot, '..', '.env.probe');

  if (existsSync(envPath)) {
    dotenv.config({ path: envPath });
  } else if (existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath });
  }

  const resolvedEnvPath = existsSync(envPath) ? envPath : rootEnvPath;
  const resultsDir = resolve(packageRoot, 'results');
  await mkdir(resultsDir, { recursive: true });

  return {
    clientId: readEnv('SPOTIFY_CLIENT_ID'),
    clientSecret: readEnv('SPOTIFY_CLIENT_SECRET'),
    refreshToken: readEnv('SPOTIFY_REFRESH_TOKEN'),
    testPlaylistId: readEnv('TEST_PLAYLIST_ID'),
    probeTrackId: readEnv('PROBE_TRACK_ID', '4u7EnebtmKWzUH433cf5Qv'),
    probeTrackIsrc: readEnv('PROBE_TRACK_ISRC', 'GBUM71029604'),
    probeArtistId: readEnv('PROBE_ARTIST_ID', '1dfeR4HaWDbWqFHLkxsg1d'),
    probePublicPlaylistId: readEnv('PROBE_PUBLIC_PLAYLIST_ID', '37i9dQZF1DXcBWIGoYBM5M'),
    envPath: resolvedEnvPath,
    resultsDir,
  };
}

export function maskClientId(clientId: string): string {
  if (!clientId) {
    return 'missing';
  }

  return clientId.length <= 8 ? `${clientId.slice(0, 2)}...` : `${clientId.slice(0, 8)}...`;
}

function readEnv(name: string, fallback = ''): string {
  return process.env[name]?.trim() || fallback;
}

function parseSectionList(raw: string): Set<ProbeSection> {
  const parsed = new Set<ProbeSection>();

  for (const value of raw.split(',')) {
    const normalized = value.trim().toUpperCase();
    if (!normalized) {
      continue;
    }

    if (!sections.has(normalized as ProbeSection)) {
      throw new Error(`Unknown probe section "${value}". Valid sections: ${[...sections].join(', ')}`);
    }

    parsed.add(normalized as ProbeSection);
  }

  return parsed;
}
