import { getClientCredentialsToken, refreshUserToken } from './auth.js';
import { loadConfig, parseCliOptions, shouldRunSection } from './config.js';
import { probeDelay } from './http.js';
import { printHeader, printResult, printSection, printSummary, writeReport } from './reporter.js';
import type { ProbeContext, ProbeResult, SectionRunner } from './types.js';
import * as authProbes from './probes/auth.js';
import * as searchProbes from './probes/search.js';
import * as trackProbes from './probes/tracks.js';
import * as artistProbes from './probes/artists.js';
import * as recommendationProbes from './probes/recommendations.js';
import * as playlistProbes from './probes/playlists.js';
import * as libraryProbes from './probes/library.js';
import * as browseProbes from './probes/browse.js';

const runners: SectionRunner[] = [
  { section: 'AUTH', run: authProbes.run },
  { section: 'SEARCH', run: searchProbes.run },
  { section: 'TRACKS', run: trackProbes.run },
  { section: 'ARTISTS', run: artistProbes.run },
  { section: 'RECOMMENDATIONS', run: recommendationProbes.run },
  { section: 'PLAYLISTS', run: playlistProbes.run },
  { section: 'LIBRARY', run: libraryProbes.run },
  { section: 'BROWSE', run: browseProbes.run },
];

async function main(): Promise<void> {
  const options = parseCliOptions(process.argv.slice(2));
  const config = await loadConfig();
  const context: ProbeContext = {
    config,
    options,
    clientToken: null,
    userToken: null,
    shared: {},
  };
  const results: ProbeResult[] = [];

  printHeader(config.clientId);

  if (!shouldRunSection('AUTH', options)) {
    await initializeTokens(context);
  }

  for (const runner of runners) {
    if (!shouldRunSection(runner.section, options)) {
      continue;
    }

    printSection(runner.section);
    const sectionResults = await runner.run(context);
    for (const result of sectionResults) {
      results.push(result);
      printResult(result);
      await probeDelay();
    }
  }

  const { report, datedPath } = await writeReport(config, results);
  printSummary(report, datedPath);

  if (report.mvpBlockers.length > 0) {
    process.exitCode = 2;
  } else if (report.endpointsUnexpected.length > 0) {
    process.exitCode = 1;
  }
}

async function initializeTokens(context: ProbeContext): Promise<void> {
  const clientToken = await getClientCredentialsToken(context.config);
  context.clientToken = clientToken.body.access_token ?? null;

  if (!context.options.headless || context.config.refreshToken) {
    const userToken = await refreshUserToken(context.config);
    context.userToken = userToken.body.access_token ?? null;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
