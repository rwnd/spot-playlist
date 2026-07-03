import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { maskClientId } from './config.js';
import type { CapabilityReport, ProbeConfig, ProbeResult, ProbeSection, ProbeStatus } from './types.js';

const MVP_BLOCKER_IDS = new Set(['SRCH-01', 'SRCH-03', 'SRCH-04', 'PL-01', 'PL-06']);

export interface WrittenReport {
  report: CapabilityReport;
  datedPath: string;
  latestPath: string;
}

export function buildReport(config: ProbeConfig, probes: ProbeResult[]): CapabilityReport {
  const endpointsWorking = probes.filter((probe) => probe.status === 'PASS').map((probe) => probe.id);
  const endpointsFailing = probes
    .filter((probe) => probe.status === 'FAIL_EXPECTED' || probe.status === 'FAIL_UNEXPECTED')
    .map((probe) => probe.id);
  const endpointsUnexpected = probes
    .filter((probe) => probe.status === 'FAIL_UNEXPECTED' || probe.status === 'PASS_UNEXPECTED')
    .map((probe) => probe.id);
  const mvpBlockers = probes
    .filter((probe) => MVP_BLOCKER_IDS.has(probe.id) && probe.status === 'FAIL_UNEXPECTED')
    .map((probe) => `${probe.id}: ${probe.notes || probe.name}`);

  return {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: maskClientId(config.clientId),
    authFlows: {
      clientCredentials: endpointsWorking.includes('AUTH-01'),
      pkce: endpointsWorking.includes('AUTH-02'),
    },
    endpointsWorking,
    endpointsFailing,
    endpointsUnexpected,
    previewUrlCoverage: readNumberProbe(probes, 'SRCH-08'),
    searchResultCap: readSearchCap(probes),
    mvpBlockers,
    probes,
  };
}

export async function writeReport(config: ProbeConfig, probes: ProbeResult[]): Promise<WrittenReport> {
  const report = buildReport(config, probes);
  const date = report.generatedAt.slice(0, 10);
  const datedPath = join(config.resultsDir, `probe-report-${date}.json`);
  const latestPath = resolve(config.resultsDir, '..', 'probe-report.json');
  const json = `${JSON.stringify(report, null, 2)}\n`;

  await writeFile(datedPath, json);
  await writeFile(latestPath, json);

  return { report, datedPath, latestPath };
}

export function printHeader(clientId: string): void {
  console.log(`[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${maskClientId(clientId)}`);
}

export function printSection(section: ProbeSection): void {
  console.log('');
  console.log(`-- ${section} ${'-'.repeat(Math.max(0, 44 - section.length))}`);
}

export function printResult(result: ProbeResult): void {
  const http = result.httpStatus === null ? '---' : String(result.httpStatus);
  const latency = `${result.latencyMs}ms`.padStart(7);
  const status = result.status.padEnd(15);
  const note = result.notes ? `  ${result.notes}` : '';
  console.log(`${result.id.padEnd(8)} ${status} [${http}] ${latency}  ${result.name}${note}`);
}

export function printSummary(report: CapabilityReport, datedPath: string): void {
  console.log('');
  console.log('-- SUMMARY ------------------------------------');
  console.log(`Total probes:       ${report.probes.length}`);

  for (const status of ['PASS', 'FAIL_EXPECTED', 'FAIL_UNEXPECTED', 'PASS_UNEXPECTED', 'RATE_LIMITED', 'SKIP'] satisfies ProbeStatus[]) {
    const count = report.probes.filter((probe) => probe.status === status).length;
    if (count > 0) {
      console.log(`${status.padEnd(18)} ${count}`);
    }
  }

  console.log(`MVP blockers:       ${report.mvpBlockers.length === 0 ? 'none' : report.mvpBlockers.join('; ')}`);
  console.log(`Preview URL ratio:  ${report.previewUrlCoverage}`);
  console.log(`Search result cap:  ${report.searchResultCap}`);
  console.log(`Report written to:  ${datedPath}`);
}

function readNumberProbe(probes: ProbeResult[], id: string): number {
  const probe = probes.find((item) => item.id === id);
  const match = probe?.notes.match(/ratio=([0-9.]+)/);
  return match ? Number.parseFloat(match[1]) : 0;
}

function readSearchCap(probes: ProbeResult[]): number {
  const probe = probes.find((item) => item.id === 'SRCH-02');
  const match = probe?.notes.match(/actual items=([0-9]+)/);
  return match ? Number.parseInt(match[1], 10) : 0;
}
