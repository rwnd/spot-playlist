import { config as loadEnv } from 'dotenv';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';

import { getClientCredentialsToken, refreshAccessToken } from './auth.js';
import { runAuthProbes } from './probes/auth.js';
import { runSearchProbes } from './probes/search.js';
import { runTrackProbes } from './probes/tracks.js';
import { runArtistProbes } from './probes/artists.js';
import { runRecommendationProbes } from './probes/recommendations.js';
import { runPlaylistProbes } from './probes/playlists.js';
import { runLibraryProbes } from './probes/library.js';
import { runBrowseProbes } from './probes/browse.js';
import { buildReport, writeReport, printSummary } from './reporter.js';
import type { ProbeConfig, ProbeResult } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_PROBE_PATH = resolve(__dirname, '..', '.env.probe');

// Load .env.probe if it exists
if (existsSync(ENV_PROBE_PATH)) {
  loadEnv({ path: ENV_PROBE_PATH });
} else {
  loadEnv({ path: resolve(__dirname, '..', '.env') });
}

// ── CLI arg parsing ────────────────────────────────────────────────────────────

function parseArgs(): {
  headless: boolean;
  only: string | null;
  skip: string[];
} {
  const args = process.argv.slice(2);
  const headless = args.includes('--headless');
  const onlyArg = args.find(a => a.startsWith('--only='));
  const only = onlyArg ? onlyArg.replace('--only=', '') : null;
  const skipArg = args.find(a => a.startsWith('--skip='));
  const skip = skipArg ? skipArg.replace('--skip=', '').split(',') : [];
  return { headless, only, skip };
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function header(section: string): void {
  const width = 56;
  const dashes = '─'.repeat(width - section.length - 3);
  console.log(`\n── ${section} ${dashes}`);
}

function printResult(r: ProbeResult): void {
  const icon =
    r.status === 'PASS' ? '✓' :
    r.status === 'FAIL_EXPECTED' ? '✗' :
    r.status === 'PASS_UNEXPECTED' ? '⚡' :
    r.status === 'FAIL_UNEXPECTED' ? '⛔' :
    r.status === 'RATE_LIMITED' ? '⏳' : '·';

  const statusLabel =
    r.status === 'FAIL_EXPECTED' ? ' (expected fail) ✓' :
    r.status === 'PASS_UNEXPECTED' ? ' ← UNEXPECTED PASS' :
    r.status === 'FAIL_UNEXPECTED' ? ' ← UNEXPECTED FAIL — MVP BLOCKER?' :
    r.status === 'RATE_LIMITED' ? ' ← RATE LIMITED' : '';

  const httpPart = r.httpStatus !== null ? `[${r.httpStatus}]` : '';
  const timePart = r.latencyMs > 0 ? `${r.latencyMs}ms` : '';

  const line = `${icon} ${r.id.padEnd(8)} ${r.name.padEnd(45)} ${httpPart.padEnd(6)} ${timePart}${statusLabel}`;
  console.log(line);
  if (r.notes) {
    console.log(`  → ${r.notes}`);
  }
}

// ── Main ───────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const { headless, only, skip } = parseArgs();

  const clientId = process.env['SPOTIFY_CLIENT_ID'];
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'];
  const refreshToken = process.env['SPOTIFY_REFRESH_TOKEN'] ?? null;
  const testPlaylistId = process.env['TEST_PLAYLIST_ID'] ?? null;

  if (!clientId || !clientSecret) {
    console.error('Error: SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET must be set in .env.probe');
    console.error('Copy .env.probe.example to .env.probe and fill in your credentials.');
    process.exit(1);
  }

  const probeConfig: Partial<ProbeConfig> = {
    headless,
    only: only,
    skip,
    trackId: process.env['PROBE_TRACK_ID'] ?? '4u7EnebtmKWzUH433cf5Qv',
    trackIsrc: process.env['PROBE_TRACK_ISRC'] ?? 'GBUM71029604',
    artistId: process.env['PROBE_ARTIST_ID'] ?? '1dfeR4HaWDbWqFHLkxsg1d',
    publicPlaylistId: process.env['PROBE_PUBLIC_PLAYLIST_ID'] ?? '37i9dQZF1DXcBWIGoYBM5M',
    testPlaylistId,
    userToken: null,
    clientCredentialsToken: '',
  };

  console.log(`[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${clientId.slice(0, 8)}...`);
  if (headless) console.log('Mode: --headless (user-scoped probes skipped)');
  if (only) console.log(`Filter: --only=${only}`);
  if (skip.length) console.log(`Skipping: ${skip.join(', ')}`);

  // ── Phase 1: Get tokens ──────────────────────────────────────────────────────

  let clientCredToken: string;
  try {
    const tokenResp = await getClientCredentialsToken(clientId, clientSecret);
    clientCredToken = tokenResp.access_token;
    probeConfig.clientCredentialsToken = clientCredToken;
  } catch (err) {
    console.error(`\n⛔ Fatal: Could not obtain client credentials token: ${String(err)}`);
    console.error('Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET and try again.');
    process.exit(1);
  }

  let userToken: string | null = null;
  if (!headless && refreshToken) {
    try {
      const tokenResp = await refreshAccessToken(clientId, refreshToken);
      userToken = tokenResp.access_token;
      probeConfig.userToken = userToken;
    } catch (err) {
      console.warn(`\n⚠  Could not refresh user token: ${String(err)}`);
      console.warn('User-scoped probes will be skipped. Run npm run get-token to obtain a new refresh token.');
    }
  }

  const config = probeConfig as ProbeConfig;
  const allResults: ProbeResult[] = [];

  const shouldRun = (section: string): boolean => {
    if (skip.includes(section)) return false;
    if (only && only !== section) return false;
    return true;
  };

  // ── AUTH probes ──────────────────────────────────────────────────────────────
  let clientCredWorked = false;
  let pkceWorked = false;
  let resolvedClientCredToken = clientCredToken;
  let resolvedUserToken = userToken;
  let userId: string | null = null;

  if (shouldRun('auth')) {
    header('AUTH');
    const authOut = await runAuthProbes(config, clientId, clientSecret, refreshToken);
    authOut.results.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
    clientCredWorked = authOut.clientCredWorked;
    pkceWorked = authOut.pkceWorked;
    if (authOut.clientCredToken) resolvedClientCredToken = authOut.clientCredToken;
    if (authOut.userToken) resolvedUserToken = authOut.userToken;

    // Extract userId from AUTH-03 result for playlist creation
    const auth03 = authOut.results.find(r => r.id === 'AUTH-03');
    if (auth03?.notes) {
      const m = auth03.notes.match(/id: ([^,]+)/);
      if (m) userId = m[1];
    }
  } else {
    clientCredWorked = true; // assume if we got here with a token
    pkceWorked = !!resolvedUserToken;
  }

  // ── SEARCH probes ────────────────────────────────────────────────────────────
  let previewUrlCoverage = 0;
  let searchResultCap = -1;

  if (shouldRun('search')) {
    header('SEARCH');
    const searchOut = await runSearchProbes(config, resolvedClientCredToken);
    searchOut.results.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
    previewUrlCoverage = searchOut.previewUrlCoverage;
    searchResultCap = searchOut.searchResultCap;
  }

  // ── TRACKS probes ────────────────────────────────────────────────────────────
  if (shouldRun('tracks')) {
    header('TRACKS');
    const trackResults = await runTrackProbes(config, resolvedClientCredToken);
    trackResults.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
  }

  // ── ARTISTS probes ───────────────────────────────────────────────────────────
  if (shouldRun('artists')) {
    header('ARTISTS');
    const artistResults = await runArtistProbes(config, resolvedClientCredToken);
    artistResults.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
  }

  // ── RECOMMENDATIONS probe ────────────────────────────────────────────────────
  if (shouldRun('recommendations')) {
    header('RECOMMENDATIONS');
    const recResults = await runRecommendationProbes(config, resolvedClientCredToken);
    recResults.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
  }

  // ── PLAYLISTS probes (requires user token) ───────────────────────────────────
  if (shouldRun('playlists')) {
    header('PLAYLISTS');
    if (!resolvedUserToken) {
      console.log('  · Skipped: no user token available (run without --headless and provide SPOTIFY_REFRESH_TOKEN)');
      const playlistIds = ['PL-01','PL-02','PL-03','PL-04','PL-05','PL-06','PL-07','PL-08','PL-09','PL-10','PL-11'];
      playlistIds.forEach(id => {
        const r: ProbeResult = {
          id, name: `Playlist probe ${id}`, method: '', path: '',
          status: 'SKIP',
          httpStatus: null, latencyMs: 0, responseShape: null, errorBody: null,
          notes: 'No user token — run without --headless and provide SPOTIFY_REFRESH_TOKEN',
          timestamp: new Date().toISOString(),
        };
        allResults.push(r);
        printResult(r);
      });
    } else {
      const playlistOut = await runPlaylistProbes(config, resolvedUserToken, userId);
      playlistOut.results.forEach(r => {
        allResults.push(r);
        printResult(r);
      });
    }
  }

  // ── LIBRARY probes (requires user token) ────────────────────────────────────
  if (shouldRun('library')) {
    header('LIBRARY');
    if (!resolvedUserToken) {
      console.log('  · Skipped: no user token available');
      ['LIB-01','LIB-02','LIB-03'].forEach(id => {
        const r: ProbeResult = {
          id, name: `Library probe ${id}`, method: '', path: '',
          status: 'SKIP',
          httpStatus: null, latencyMs: 0, responseShape: null, errorBody: null,
          notes: 'No user token — run without --headless and provide SPOTIFY_REFRESH_TOKEN',
          timestamp: new Date().toISOString(),
        };
        allResults.push(r);
        printResult(r);
      });
    } else {
      const libraryResults = await runLibraryProbes(config, resolvedUserToken);
      libraryResults.forEach(r => {
        allResults.push(r);
        printResult(r);
      });
    }
  }

  // ── BROWSE probes ────────────────────────────────────────────────────────────
  if (shouldRun('browse')) {
    header('BROWSE');
    const browseResults = await runBrowseProbes(resolvedClientCredToken);
    browseResults.forEach(r => {
      allResults.push(r);
      printResult(r);
    });
  }

  // ── Report ───────────────────────────────────────────────────────────────────
  const report = buildReport(
    allResults,
    clientId,
    previewUrlCoverage,
    searchResultCap,
    pkceWorked,
    clientCredWorked,
  );

  printSummary(report);

  const reportPath = writeReport(report);
  console.log(`\nReport written to: ${reportPath}`);
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
