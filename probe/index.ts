import { loadProbeConfig, maskClientId } from './auth.js';
import { runAuthProbes } from './probes/auth.js';
import { runSearchProbes } from './probes/search.js';
import { runTrackProbes } from './probes/tracks.js';
import { runArtistProbes } from './probes/artists.js';
import { runRecommendationProbes } from './probes/recommendations.js';
import { runPlaylistProbes } from './probes/playlists.js';
import { runLibraryProbes } from './probes/library.js';
import { runBrowseProbes } from './probes/browse.js';
import {
  buildReport,
  printProbeResult,
  printSection,
  printSummary,
  writeReport,
} from './reporter.js';
import type { ProbeContext, ProbeResult } from './types.js';
import { PROBE_DELAY_MS } from './types.js';
import { delay } from './utils.js';

interface CliOptions {
  headless: boolean;
  only: string | null;
  skip: string[];
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { headless: false, only: null, skip: [] };

  for (const arg of argv) {
    if (arg === '--headless') {
      options.headless = true;
    } else if (arg.startsWith('--only=')) {
      options.only = arg.slice('--only='.length).toLowerCase();
    } else if (arg.startsWith('--skip=')) {
      options.skip = arg
        .slice('--skip='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase());
    }
  }

  return options;
}

type ProbeRunner = {
  category: string;
  key: string;
  requiresUser: boolean;
  run: (ctx: ProbeContext) => Promise<ProbeResult[]>;
};

const PROBE_RUNNERS: ProbeRunner[] = [
  { category: 'AUTH', key: 'auth', requiresUser: false, run: runAuthProbes },
  { category: 'SEARCH', key: 'search', requiresUser: false, run: runSearchProbes },
  { category: 'TRACKS', key: 'tracks', requiresUser: false, run: runTrackProbes },
  { category: 'ARTISTS', key: 'artists', requiresUser: false, run: runArtistProbes },
  { category: 'RECOMMENDATIONS', key: 'recommendations', requiresUser: false, run: runRecommendationProbes },
  { category: 'PLAYLISTS', key: 'playlists', requiresUser: true, run: runPlaylistProbes },
  { category: 'LIBRARY', key: 'library', requiresUser: true, run: runLibraryProbes },
  { category: 'BROWSE', key: 'browse', requiresUser: false, run: runBrowseProbes },
];

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const config = loadProbeConfig();

  console.log(`\n[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${maskClientId(config.clientId) || '(not configured)'}`);

  if (options.headless && !config.refreshToken) {
    console.log('\nHeadless mode: user-auth probes will be SKIPPED (no refresh token).\n');
  }

  const ctx: ProbeContext = {
    config,
    clientCredentialsToken: null,
    userToken: null,
    headless: options.headless,
    testPlaylistId: config.testPlaylistId,
    state: {
      searchBasicItems: null,
      searchCapCount: null,
      searchOffset0Ids: null,
      singleTrack: null,
      userProduct: null,
      userCountry: null,
      addedTrackUris: [],
      playlistItemCount: null,
    },
  };

  const allResults: ProbeResult[] = [];

  // Auth always runs first (unless skipped) to populate tokens for other probes
  const authRunner = PROBE_RUNNERS.find((r) => r.key === 'auth')!;
  if (!options.skip.includes('auth')) {
    const authResults = await authRunner.run(ctx);
    allResults.push(...authResults);

    if (!options.only || options.only === 'auth') {
      printSection(authRunner.category);
      for (const probe of authResults) {
        printProbeResult(probe);
        await delay(PROBE_DELAY_MS);
      }
      if (ctx.state.userProduct) {
        console.log(`  → product: ${ctx.state.userProduct}, country: ${ctx.state.userCountry}`);
      }
    }
  }

  for (const runner of PROBE_RUNNERS) {
    if (runner.key === 'auth') continue;
    if (options.only && runner.key !== options.only) continue;
    if (options.skip.includes(runner.key)) continue;

    if (runner.requiresUser && !config.refreshToken) {
      printSection(runner.category);
      console.log(
        `  (skipped — no refresh token; run npm run get-token --workspace=probe)`,
      );
      continue;
    }

    if (runner.requiresUser && !ctx.userToken && !options.skip.includes('auth')) {
      printSection(runner.category);
      console.log(`  (skipped — auth probes did not produce a user token)`);
      continue;
    }

    printSection(runner.category);
    const results = await runner.run(ctx);
    for (const probe of results) {
      printProbeResult(probe);
      allResults.push(probe);
      await delay(PROBE_DELAY_MS);
    }
  }

  const report = buildReport(ctx, allResults);
  printSummary(report);

  const reportPath = writeReport(report);
  console.log(`\nReport written to: ${reportPath}`);
  console.log(`Latest copy:       probe-report.json\n`);

  if (report.mvpBlockers.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Probe crashed:', err);
  process.exit(1);
});
