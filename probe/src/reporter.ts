import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import type { ProbeResult, CapabilityReport } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const RESULTS_DIR = join(__dirname, '..', 'results');

// MVP-critical probe IDs — FAIL_UNEXPECTED on any of these is a blocker
const MVP_CRITICAL: string[] = ['SRCH-01', 'SRCH-03', 'SRCH-04', 'PL-01', 'PL-06'];

export function buildReport(
  probes: ProbeResult[],
  clientId: string,
  previewUrlCoverage: number,
  searchResultCap: number,
  pkceWorked: boolean,
  clientCredWorked: boolean,
): CapabilityReport {
  const endpointsWorking = probes
    .filter(p => p.status === 'PASS' || p.status === 'PASS_UNEXPECTED')
    .map(p => p.id);

  const endpointsFailing = probes
    .filter(p => p.status === 'FAIL_UNEXPECTED' || p.status === 'FAIL_EXPECTED')
    .map(p => p.id);

  const endpointsUnexpected = probes
    .filter(p => p.status === 'FAIL_UNEXPECTED' || p.status === 'PASS_UNEXPECTED')
    .map(p => p.id);

  const mvpBlockers = probes
    .filter(p => MVP_CRITICAL.includes(p.id) && p.status === 'FAIL_UNEXPECTED')
    .map(p => p.id);

  return {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: clientId.slice(0, 8) + '...',
    authFlows: {
      clientCredentials: clientCredWorked,
      pkce: pkceWorked,
    },
    endpointsWorking,
    endpointsFailing,
    endpointsUnexpected,
    previewUrlCoverage,
    searchResultCap,
    mvpBlockers,
    probes,
  };
}

export function writeReport(report: CapabilityReport): string {
  mkdirSync(RESULTS_DIR, { recursive: true });

  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `probe-report-${dateStr}.json`;
  const outPath = join(RESULTS_DIR, filename);

  writeFileSync(outPath, JSON.stringify(report, null, 2));
  return outPath;
}

export function printSummary(report: CapabilityReport): void {
  const total = report.probes.length;
  const pass = report.probes.filter(p => p.status === 'PASS').length;
  const failExpected = report.probes.filter(p => p.status === 'FAIL_EXPECTED').length;
  const failUnexpected = report.probes.filter(p => p.status === 'FAIL_UNEXPECTED').length;
  const passUnexpected = report.probes.filter(p => p.status === 'PASS_UNEXPECTED').length;
  const skip = report.probes.filter(p => p.status === 'SKIP').length;
  const rateLimited = report.probes.filter(p => p.status === 'RATE_LIMITED').length;

  console.log('\n── SUMMARY ───────────────────────────────────────────────');
  console.log(`Total probes:      ${total}`);
  console.log(`PASS:              ${pass}`);
  console.log(`FAIL_EXPECTED:     ${failExpected}  (confirmed deprecated endpoints)`);
  console.log(`FAIL_UNEXPECTED:   ${failUnexpected}  ${failUnexpected === 0 ? '← MVP is unblocked' : '← INVESTIGATE'}`);
  console.log(`PASS_UNEXPECTED:   ${passUnexpected}  (deprecated endpoints that still work)`);
  console.log(`SKIP:              ${skip}  (requires auth not available)`);
  if (rateLimited > 0) {
    console.log(`RATE_LIMITED:      ${rateLimited}`);
  }

  console.log(`\npreview_url coverage: ${(report.previewUrlCoverage * 100).toFixed(0)}%`);
  console.log(`Search result cap:    ${report.searchResultCap === -1 ? 'unknown' : report.searchResultCap}`);

  if (report.mvpBlockers.length > 0) {
    console.log(`\n⛔ MVP BLOCKERS: ${report.mvpBlockers.join(', ')}`);
  } else {
    console.log('\n✓  MVP blockers: none');
  }

  if (report.endpointsUnexpected.length > 0) {
    console.log(`\n⚠  Unexpected results: ${report.endpointsUnexpected.join(', ')}`);
  }
}
