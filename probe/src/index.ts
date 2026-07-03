import { acquireTokens } from './auth.js';
import { loadConfig, shouldRunCategory } from './config.js';
import type { ProbeContext } from './context.js';
import { buildReport, printCategoryHeader, printResult, printSummary, writeReport } from './reporter.js';
import type { ProbeCategory, ProbeMetrics, ProbeResult } from './types.js';

import * as authProbes from './probes/auth.js';
import * as searchProbes from './probes/search.js';
import * as trackProbes from './probes/tracks.js';
import * as artistProbes from './probes/artists.js';
import * as recommendationProbes from './probes/recommendations.js';
import * as playlistProbes from './probes/playlists.js';
import * as libraryProbes from './probes/library.js';
import * as browseProbes from './probes/browse.js';

const CATEGORY_RUNNERS: Record<ProbeCategory, { title: string; run: (ctx: ProbeContext) => Promise<ProbeResult[]> }> = {
  auth: { title: 'Auth', run: authProbes.run },
  search: { title: 'Search', run: searchProbes.run },
  tracks: { title: 'Tracks', run: trackProbes.run },
  artists: { title: 'Artists', run: artistProbes.run },
  recommendations: { title: 'Recommendations', run: recommendationProbes.run },
  playlists: { title: 'Playlists', run: playlistProbes.run },
  library: { title: 'Library', run: libraryProbes.run },
  browse: { title: 'Browse', run: browseProbes.run },
};

const CATEGORY_ORDER: ProbeCategory[] = [
  'auth',
  'search',
  'tracks',
  'artists',
  'recommendations',
  'playlists',
  'library',
  'browse',
];

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const config = loadConfig(argv);

  console.log(`[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${config.clientId.slice(0, 8)}...`);
  if (config.headless) console.log('Mode: --headless (Flow B probes will SKIP if no refresh token is stored)');
  if (config.only) console.log(`Filter: --only=${config.only.join(',')}`);
  if (config.skip) console.log(`Filter: --skip=${config.skip.join(',')}`);

  const tokens = await acquireTokens(config);

  if (!tokens.clientToken) {
    console.warn(
      '\n\u26a0 Client credentials token could not be obtained — catalog probes (search/tracks/artists/recommendations/browse) will fail. Check SPOTIFY_CLIENT_ID/SECRET.',
    );
  }
  if (!config.refreshToken) {
    console.log(
      '\n\u2139 No SPOTIFY_REFRESH_TOKEN set — Flow B probes (playlists/library/user profile) will SKIP.' +
        (config.headless ? '' : ' Run `npm run get-token` for an interactive one-time login.'),
    );
  } else if (!tokens.userToken) {
    console.warn('\n\u26a0 Stored refresh token failed to refresh — Flow B probes will SKIP. Re-run `npm run get-token`.');
  }

  const metrics: ProbeMetrics = { previewUrlCoverage: null, searchResultCap: null, userProfile: null };
  const ctx: ProbeContext = { config, clientToken: tokens.clientToken, userToken: tokens.userToken, tokens, metrics };

  const allResults: ProbeResult[] = [];

  for (const category of CATEGORY_ORDER) {
    if (!shouldRunCategory(category, config)) continue;
    const { title, run } = CATEGORY_RUNNERS[category];
    printCategoryHeader(title);
    const results = await run(ctx);
    for (const result of results) printResult(result);
    allResults.push(...results);
  }

  const report = buildReport(allResults, config, metrics, {
    clientCredentials: Boolean(tokens.clientToken),
    pkce: Boolean(tokens.userToken),
  });

  printSummary(report);
  const { latestPath, datedPath } = writeReport(report);
  console.log(`\nReport written to: ${latestPath}`);
  console.log(`Dated copy written to: ${datedPath}`);

  const hasBlockers = report.mvpBlockers.length > 0;
  process.exitCode = hasBlockers ? 1 : 0;
}

main().catch((err) => {
  console.error('\nProbe run crashed:', err instanceof Error ? err.stack : err);
  process.exitCode = 1;
});
