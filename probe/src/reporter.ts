import fs from 'node:fs';
import type { CapabilityReport, ProbeMetrics, ProbeResult, ProbeStatus } from './types.js';
import { LATEST_REPORT_PATH, RESULTS_DIR } from './config.js';
import type { ProbeConfig } from './config.js';

const ICONS: Record<ProbeStatus, string> = {
  PASS: '\u2713', // ✓
  FAIL_EXPECTED: '\u2717', // ✗ (predicted, confirmed dead — this is a "good" fail)
  FAIL_UNEXPECTED: '\u2717', // ✗ (needs investigation)
  PASS_UNEXPECTED: '\u26a0', // ⚠
  SKIP: '\u00b7', // ·
};

export function printCategoryHeader(title: string): void {
  const bar = '\u2500'.repeat(Math.max(1, 46 - title.length - 4));
  console.log(`\n\u2500\u2500 ${title.toUpperCase()} ${bar}`);
}

export function printResult(result: ProbeResult): void {
  const icon = ICONS[result.status];
  const httpPart = result.httpStatus !== null ? `[${result.httpStatus}]` : '[--]';
  const flag =
    result.status === 'FAIL_UNEXPECTED'
      ? '  \u26a0 NEEDS INVESTIGATION'
      : result.status === 'PASS_UNEXPECTED'
        ? '  \u26a0 DOCUMENT'
        : '';
  console.log(
    `${icon} ${result.id.padEnd(8)} ${result.name.padEnd(38)} ${httpPart.padEnd(6)} ${String(result.latencyMs).padStart(5)}ms  ${result.notes}${flag}`,
  );
}

export function printSubNote(note: string): void {
  console.log(`  \u2192 ${note}`);
}

const MVP_BLOCKER_PROBE_IDS = ['SRCH-01', 'SRCH-03', 'SRCH-04', 'PL-01', 'PL-06'];

export function buildReport(
  results: ProbeResult[],
  config: ProbeConfig,
  metrics: ProbeMetrics,
  authFlows: { clientCredentials: boolean; pkce: boolean },
): CapabilityReport {
  const endpointsWorking = results.filter((r) => r.status === 'PASS').map((r) => r.id);
  const endpointsFailing = results.filter((r) => r.status === 'FAIL_EXPECTED').map((r) => r.id);
  const endpointsUnexpected = results
    .filter((r) => r.status === 'FAIL_UNEXPECTED' || r.status === 'PASS_UNEXPECTED')
    .map((r) => r.id);

  const mvpBlockers = results
    .filter((r) => MVP_BLOCKER_PROBE_IDS.includes(r.id) && r.status !== 'PASS')
    .map((r) => `${r.id} (${r.status}): ${r.notes}`);

  return {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: config.clientId ? `${config.clientId.slice(0, 8)}...` : 'unknown',
    authFlows,
    endpointsWorking,
    endpointsFailing,
    endpointsUnexpected,
    previewUrlCoverage: metrics.previewUrlCoverage,
    searchResultCap: metrics.searchResultCap,
    mvpBlockers,
    probes: results,
  };
}

export function printSummary(report: CapabilityReport): void {
  const counts: Record<ProbeStatus, number> = {
    PASS: 0,
    FAIL_EXPECTED: 0,
    FAIL_UNEXPECTED: 0,
    PASS_UNEXPECTED: 0,
    SKIP: 0,
  };
  for (const p of report.probes) counts[p.status]++;

  console.log('\n\u2500\u2500 SUMMARY \u2500'.padEnd(47, '\u2500'));
  console.log(`Total probes:     ${report.probes.length}`);
  console.log(`PASS:             ${counts.PASS}`);
  console.log(`FAIL_EXPECTED:    ${counts.FAIL_EXPECTED}  (predicted deprecated endpoints)`);
  console.log(
    `FAIL_UNEXPECTED:  ${counts.FAIL_UNEXPECTED}${counts.FAIL_UNEXPECTED === 0 ? '  \u2190 MVP is unblocked' : '  \u2190 INVESTIGATE'}`,
  );
  console.log(`PASS_UNEXPECTED:  ${counts.PASS_UNEXPECTED}${counts.PASS_UNEXPECTED > 0 ? '  (document these)' : ''}`);
  console.log(`SKIP:             ${counts.SKIP}`);

  if (report.previewUrlCoverage !== null) {
    console.log(`\nPreview URL coverage: ${(report.previewUrlCoverage * 100).toFixed(0)}%`);
  }
  if (report.searchResultCap !== null) {
    console.log(`Search result cap:    ${report.searchResultCap}`);
  }

  console.log(
    report.mvpBlockers.length === 0
      ? '\nMVP blockers: none'
      : `\nMVP blockers (${report.mvpBlockers.length}):\n${report.mvpBlockers.map((b) => `  - ${b}`).join('\n')}`,
  );
}

export function writeReport(report: CapabilityReport): { latestPath: string; datedPath: string } {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const dateStamp = report.generatedAt.slice(0, 10); // YYYY-MM-DD
  const datedPath = `${RESULTS_DIR}/probe-report-${dateStamp}.json`;
  const json = JSON.stringify(report, null, 2);

  fs.writeFileSync(LATEST_REPORT_PATH, json, 'utf-8');
  fs.writeFileSync(datedPath, json, 'utf-8');

  return { latestPath: LATEST_REPORT_PATH, datedPath };
}
