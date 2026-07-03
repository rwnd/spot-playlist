#!/usr/bin/env node
/**
 * RFC-001 — Spotify Web API capability probe.
 *
 * Runs a structured battery of API calls against a real app credential and
 * writes probe-report.json: the capability manifest the product build is
 * gated on. See README.md in this directory.
 *
 * Flags:
 *   --headless          skip all Flow B (user-auth) probes — CI safe
 *   --only=<categories> comma-separated category filter (e.g. --only=playlists,search)
 *   --skip=<categories> comma-separated categories to skip (e.g. --skip=auth is NOT
 *                       allowed to skip token acquisition; it hides auth probe output only)
 */
import type { ProbeContext, ProbeResult, ProbeSuite } from './types.js';
import { loadConfig } from './config.js';
import { getClientCredentialsToken, refreshUserToken } from './auth.js';
import { sectionHeader } from './runner.js';
import { buildReport, printSummary, writeReport } from './reporter.js';

import { authSuite } from './probes/auth.js';
import { searchSuite } from './probes/search.js';
import { tracksSuite } from './probes/tracks.js';
import { artistsSuite } from './probes/artists.js';
import { recommendationsSuite } from './probes/recommendations.js';
import { playlistsSuite } from './probes/playlists.js';
import { librarySuite } from './probes/library.js';
import { browseSuite } from './probes/browse.js';

const ALL_SUITES: ProbeSuite[] = [
  authSuite,
  searchSuite,
  tracksSuite,
  artistsSuite,
  recommendationsSuite,
  playlistsSuite,
  librarySuite,
  browseSuite,
];

interface CliArgs {
  headless: boolean;
  only: string[] | null;
  skip: string[];
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { headless: false, only: null, skip: [] };
  for (const arg of argv) {
    if (arg === '--headless') args.headless = true;
    else if (arg.startsWith('--only=')) args.only = arg.slice(7).split(',').map((s) => s.trim().toLowerCase());
    else if (arg.startsWith('--skip=')) args.skip = arg.slice(7).split(',').map((s) => s.trim().toLowerCase());
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: npm run probe -- [--headless] [--only=cat1,cat2] [--skip=cat1]');
      console.log(`Categories: ${ALL_SUITES.map((s) => s.category).join(', ')}`);
      process.exit(0);
    } else {
      console.error(`Unknown flag: ${arg} (see --help)`);
      process.exit(2);
    }
  }
  const known = new Set(ALL_SUITES.map((s) => s.category));
  for (const cat of [...(args.only ?? []), ...args.skip]) {
    if (!known.has(cat)) {
      console.error(`Unknown category "${cat}". Known: ${[...known].join(', ')}`);
      process.exit(2);
    }
  }
  return args;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const cfg = loadConfig();

  console.log(`[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${cfg.clientId.slice(0, 8)}...${args.headless ? '  (headless — Flow B probes skipped)' : ''}`);

  const ctx: ProbeContext = {
    cfg,
    appToken: null,
    userToken: null,
    headless: args.headless,
    artifacts: {},
  };

  const suites = ALL_SUITES.filter(
    (s) => (args.only === null || args.only.includes(s.category)) && !args.skip.includes(s.category),
  );

  // The auth suite acquires tokens as a side effect. If it is filtered out,
  // acquire them silently so the remaining suites can still run.
  if (!suites.some((s) => s.category === 'auth')) {
    const cc = await getClientCredentialsToken(cfg);
    ctx.appToken = cc.token;
    if (!ctx.appToken) {
      console.error(`Could not obtain client-credentials token (HTTP ${cc.httpStatus}): ${JSON.stringify(cc.body)}`);
      process.exit(2);
    }
    if (!args.headless && cfg.refreshToken) {
      const refresh = await refreshUserToken(cfg);
      ctx.userToken = refresh.token;
      if (!ctx.userToken) {
        console.error(`Warning: refresh token exchange failed (HTTP ${refresh.httpStatus}) — user probes will be skipped`);
      }
    }
  }

  const allResults: ProbeResult[] = [];
  let aborted = false;
  for (const suite of suites) {
    sectionHeader(suite.title);
    // A dead app token means every subsequent probe would just report the
    // same auth failure — stop early with a clear message instead.
    if (suite.category !== 'auth' && ctx.appToken === null) {
      console.log('  Aborting remaining suites: no app token (AUTH-01 failed). Fix credentials first.');
      aborted = true;
      break;
    }
    allResults.push(...(await suite.run(ctx)));
  }

  const report = buildReport(allResults, {
    clientId: cfg.clientId,
    clientCredentialsOk: ctx.appToken !== null,
    pkceOk: ctx.userToken !== null,
    previewUrlCoverage: ctx.artifacts.previewUrlCoverage ?? null,
    searchResultCap: ctx.artifacts.searchResultCap ?? null,
  });
  const paths = writeReport(report);
  printSummary(report, paths);

  // §9 binary go/no-go: non-zero exit iff an MVP-blocker capability failed.
  // (Headless runs skip PL-01/PL-06 — skips are not counted as blockers,
  // but a headless run alone cannot green-light the MVP.)
  process.exit(aborted || report.mvpBlockers.length > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Probe crashed:', err);
  process.exit(2);
});
