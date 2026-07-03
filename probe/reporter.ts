import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CapabilityReport, ProbeResult } from './types.js';

const PROBE_DIR = dirname(fileURLToPath(import.meta.url));

/** RFC-001 §9 — probes that must PASS for the MVP build to start. */
const MVP_BLOCKER_PROBES: Record<string, string> = {
  'SRCH-01': 'Can search catalog by text (core discovery loop)',
  'SRCH-03': 'Search pagination works (core discovery loop)',
  'SRCH-04': 'Can search by ISRC (track resolution)',
  'PL-01': "Can read user's playlists (playlist selection UI)",
  'PL-06': 'Can add tracks to playlist (the only write the product does)',
};

export function buildReport(
  probes: ProbeResult[],
  meta: {
    clientId: string;
    clientCredentialsOk: boolean;
    pkceOk: boolean;
    previewUrlCoverage: number | null;
    searchResultCap: number | null;
  },
): CapabilityReport {
  const byStatus = (s: ProbeResult['status']) => probes.filter((p) => p.status === s).map((p) => p.id);

  // RFC-001 §9: only FAIL_UNEXPECTED blocks. SKIPs (e.g. headless runs) do
  // not fail the exit code, but a run with skipped blocker probes cannot
  // green-light the MVP — the summary calls that out.
  const mvpBlockers = probes
    .filter((p) => p.id in MVP_BLOCKER_PROBES && p.status === 'FAIL_UNEXPECTED')
    .map((p) => `${p.id}: ${MVP_BLOCKER_PROBES[p.id]} — status ${p.status} (HTTP ${p.httpStatus ?? 'n/a'})`);

  return {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: `${meta.clientId.slice(0, 8)}...`,
    authFlows: {
      clientCredentials: meta.clientCredentialsOk,
      pkce: meta.pkceOk,
    },
    endpointsWorking: [...byStatus('PASS'), ...byStatus('PASS_UNEXPECTED')],
    endpointsFailing: [...byStatus('FAIL_EXPECTED'), ...byStatus('FAIL_UNEXPECTED')],
    endpointsUnexpected: [...byStatus('PASS_UNEXPECTED'), ...byStatus('FAIL_UNEXPECTED')],
    previewUrlCoverage: meta.previewUrlCoverage,
    searchResultCap: meta.searchResultCap,
    mvpBlockers,
    probes,
  };
}

/**
 * Writes the working copy (probe/probe-report.json, gitignored) and a dated
 * copy under probe/results/ meant to be committed (RFC-001 §11).
 */
export function writeReport(report: CapabilityReport): { workingPath: string; datedPath: string } {
  const json = JSON.stringify(report, null, 2) + '\n';

  const workingPath = join(PROBE_DIR, 'probe-report.json');
  writeFileSync(workingPath, json);

  const date = report.generatedAt.slice(0, 10); // YYYY-MM-DD
  const resultsDir = join(PROBE_DIR, 'results');
  mkdirSync(resultsDir, { recursive: true });
  const datedPath = join(resultsDir, `probe-report-${date}.json`);
  writeFileSync(datedPath, json);

  return { workingPath, datedPath };
}

export function printSummary(report: CapabilityReport, paths: { workingPath: string; datedPath: string }): void {
  const count = (s: ProbeResult['status']) => report.probes.filter((p) => p.status === s).length;

  console.log('\n\u2500\u2500 SUMMARY \u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500');
  console.log(`Total probes:     ${report.probes.length}`);
  console.log(`PASS:             ${count('PASS')}`);
  console.log(`FAIL_EXPECTED:    ${count('FAIL_EXPECTED')}  (predicted deprecated endpoints)`);
  console.log(`FAIL_UNEXPECTED:  ${count('FAIL_UNEXPECTED')}${count('FAIL_UNEXPECTED') === 0 ? '  \u2190 MVP is unblocked' : '  \u2190 INVESTIGATE'}`);
  console.log(`PASS_UNEXPECTED:  ${count('PASS_UNEXPECTED')}`);
  console.log(`SKIP:             ${count('SKIP')}`);

  if (report.previewUrlCoverage !== null) {
    console.log(`\npreview_url coverage: ${(report.previewUrlCoverage * 100).toFixed(0)}%`);
  }
  if (report.searchResultCap !== null) {
    console.log(`search result cap:    ${report.searchResultCap} per request`);
  }

  const skippedBlockers = report.probes.filter((p) => p.id in MVP_BLOCKER_PROBES && p.status === 'SKIP');
  if (report.mvpBlockers.length === 0) {
    console.log('\nMVP blockers: none');
    if (skippedBlockers.length > 0) {
      console.log(
        `Note: blocker probes skipped this run (${skippedBlockers.map((p) => p.id).join(', ')}) — ` +
          'a full (non-headless) run is required to green-light the MVP.',
      );
    }
  } else {
    console.log('\nMVP BLOCKERS \u2014 do not start the product build until resolved:');
    for (const b of report.mvpBlockers) console.log(`  \u2022 ${b}`);
  }

  console.log(`\nReport written to: ${paths.workingPath}`);
  console.log(`Dated copy:        ${paths.datedPath}`);
}
