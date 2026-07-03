import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { maskClientId } from './auth.js';
import type { CapabilityReport, ProbeContext, ProbeResult } from './types.js';
import { MVP_BLOCKER_PROBES } from './types.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const STATUS_ICONS: Record<string, string> = {
  PASS: '✓',
  FAIL_EXPECTED: '✗',
  FAIL_UNEXPECTED: '✗',
  PASS_UNEXPECTED: '⚠',
  SKIP: '○',
};

export function printProbeResult(probe: ProbeResult): void {
  const icon = STATUS_ICONS[probe.status] ?? '?';
  const statusLabel =
    probe.status === 'FAIL_EXPECTED'
      ? 'FAIL_EXPECTED ✓'
      : probe.status === 'PASS_UNEXPECTED'
        ? 'PASS_UNEXPECTED ⚠'
        : probe.status;

  const http = probe.httpStatus != null ? `[${probe.httpStatus}]` : '[—]';
  const latency = probe.latencyMs > 0 ? `${probe.latencyMs}ms` : '—';

  console.log(
    `${icon} ${probe.id.padEnd(8)} ${probe.name.padEnd(40)} ${http.padEnd(6)} ${latency.padStart(6)}  ${probe.status !== 'PASS' && probe.status !== 'SKIP' ? statusLabel : probe.notes}`,
  );

  if (probe.status === 'PASS' && probe.notes.includes('→')) {
    console.log(`  → ${probe.notes}`);
  } else if (probe.notes && probe.status === 'PASS' && probe.id === 'SRCH-08') {
    console.log(`  → ${probe.notes}`);
  } else if (probe.errorBody && (probe.status === 'FAIL_EXPECTED' || probe.status === 'FAIL_UNEXPECTED')) {
    const errStr = JSON.stringify(probe.errorBody);
    if (errStr.length < 120) {
      console.log(`  → ${errStr}`);
    }
  }
}

export function printSection(title: string): void {
  const line = '─'.repeat(44);
  console.log(`\n── ${title.toUpperCase()} ${line.slice(title.length + 4)}`);
}

export function buildReport(ctx: ProbeContext, probes: ProbeResult[]): CapabilityReport {
  const endpointsWorking = probes.filter((p) => p.status === 'PASS').map((p) => p.id);
  const endpointsFailing = probes
    .filter((p) => p.status === 'FAIL_EXPECTED' || p.status === 'FAIL_UNEXPECTED')
    .map((p) => p.id);
  const endpointsUnexpected = probes
    .filter((p) => p.status === 'PASS_UNEXPECTED' || p.status === 'FAIL_UNEXPECTED')
    .map((p) => p.id);

  const srch08 = probes.find((p) => p.id === 'SRCH-08');
  let previewUrlCoverage: number | null = null;
  if (srch08?.notes.includes('%')) {
    const match = srch08.notes.match(/(\d+)%/);
    if (match) previewUrlCoverage = parseInt(match[1], 10) / 100;
  }

  const srch02 = probes.find((p) => p.id === 'SRCH-02');
  let searchResultCap: number | null = null;
  if (srch02?.notes.includes('actual=')) {
    const match = srch02.notes.match(/actual=(\d+)/);
    if (match) searchResultCap = parseInt(match[1], 10);
  }

  const mvpBlockers: string[] = [];
  for (const id of MVP_BLOCKER_PROBES) {
    const probe = probes.find((p) => p.id === id);
    if (!probe || probe.status === 'FAIL_UNEXPECTED' || probe.status === 'SKIP') {
      mvpBlockers.push(
        `${id}: ${probe?.status ?? 'MISSING'} — ${probe?.notes ?? 'probe did not run'}`,
      );
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: maskClientId(ctx.config.clientId),
    authFlows: {
      clientCredentials: probes.some((p) => p.id === 'AUTH-01' && p.status === 'PASS'),
      pkce: probes.some((p) => p.id === 'AUTH-02' && p.status === 'PASS'),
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

export function printSummary(report: CapabilityReport): void {
  const counts = {
    PASS: 0,
    FAIL_EXPECTED: 0,
    FAIL_UNEXPECTED: 0,
    PASS_UNEXPECTED: 0,
    SKIP: 0,
  };
  for (const p of report.probes) {
    counts[p.status]++;
  }

  printSection('SUMMARY');
  console.log(`Total probes:    ${report.probes.length}`);
  console.log(`PASS:            ${counts.PASS}`);
  console.log(`FAIL_EXPECTED:   ${counts.FAIL_EXPECTED}  (predicted deprecated endpoints)`);
  console.log(`FAIL_UNEXPECTED: ${counts.FAIL_UNEXPECTED}  ${counts.FAIL_UNEXPECTED === 0 ? '← MVP is unblocked' : '← INVESTIGATE'}`);
  console.log(`PASS_UNEXPECTED: ${counts.PASS_UNEXPECTED}`);
  console.log(`SKIP:            ${counts.SKIP}`);

  if (report.previewUrlCoverage != null) {
    console.log(`Preview URL coverage: ${Math.round(report.previewUrlCoverage * 100)}%`);
  }
  if (report.searchResultCap != null) {
    console.log(`Search result cap: ${report.searchResultCap} per request`);
  }

  console.log(
    `\nMVP blockers: ${report.mvpBlockers.length === 0 ? 'none' : report.mvpBlockers.join('; ')}`,
  );
}

export function writeReport(report: CapabilityReport): string {
  const resultsDir = resolve(__dirname, 'results');
  if (!existsSync(resultsDir)) {
    mkdirSync(resultsDir, { recursive: true });
  }

  const date = report.generatedAt.slice(0, 10);
  const datedPath = resolve(resultsDir, `probe-report-${date}.json`);
  const latestPath = resolve(__dirname, '..', 'probe-report.json');

  const json = JSON.stringify(report, null, 2);
  writeFileSync(datedPath, json, 'utf-8');
  writeFileSync(latestPath, json, 'utf-8');

  return datedPath;
}
