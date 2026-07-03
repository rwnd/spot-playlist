import type { Expectation, ProbeResult, ProbeStatus } from './types.js';
import { apiRequest, shapeOf, sleep, INTER_PROBE_DELAY_MS, type HttpOutcome, type RequestOptions } from './http.js';

export interface ProbeSpec {
  id: string;
  name: string;
  method: string;
  path: string;
  expectation: Expectation;
  token: string | null; // null => probe is skipped (auth unavailable)
  jsonBody?: unknown;
  /**
   * Extra pass criteria + note extraction, run only when the HTTP layer says 2xx.
   * Return `{ ok: false }` to downgrade a 2xx to a failure (e.g. required field missing).
   */
  inspect?: (outcome: HttpOutcome) => { ok: boolean; notes: string };
  /** Note to attach when the probe is skipped. */
  skipNote?: string;
}

function classify(expectation: Expectation, succeeded: boolean): ProbeStatus {
  if (succeeded) {
    return expectation === 'fail' ? 'PASS_UNEXPECTED' : 'PASS';
  }
  return expectation === 'pass' ? 'FAIL_UNEXPECTED' : 'FAIL_EXPECTED';
}

const STATUS_ICON: Record<ProbeStatus, string> = {
  PASS: '\u2713', // ✓
  FAIL_EXPECTED: '\u2717', // ✗ (predicted)
  FAIL_UNEXPECTED: '\u2717',
  PASS_UNEXPECTED: '\u26A0', // ⚠
  SKIP: '\u25CB', // ○
};

function printLine(r: ProbeResult): void {
  const icon = STATUS_ICON[r.status];
  const http = r.httpStatus !== null ? `[${r.httpStatus}]` : '[---]';
  const latency = `${r.latencyMs}ms`.padStart(7);
  const tag =
    r.status === 'FAIL_EXPECTED'
      ? '  FAIL_EXPECTED \u2713'
      : r.status === 'FAIL_UNEXPECTED'
        ? '  FAIL_UNEXPECTED \u2190 investigate'
        : r.status === 'PASS_UNEXPECTED'
          ? '  PASS_UNEXPECTED \u2190 document'
          : '';
  console.log(`${icon} ${r.id.padEnd(8)} ${r.name.padEnd(38)} ${http.padStart(5)} ${latency}${tag}`);
  if (r.notes) console.log(`  \u2192 ${r.notes}`);
  if ((r.status === 'FAIL_EXPECTED' || r.status === 'FAIL_UNEXPECTED') && r.errorBody != null) {
    console.log(`  \u2192 ${JSON.stringify(r.errorBody).slice(0, 300)}`);
  }
}

/**
 * Execute one probe spec: HTTP call, expectation evaluation, shape capture,
 * stdout line, and the inter-probe rate-limit delay.
 */
export async function runProbe(spec: ProbeSpec, outcomeSink?: (o: HttpOutcome) => void): Promise<ProbeResult> {
  const timestamp = new Date().toISOString();

  if (spec.token === null) {
    const result: ProbeResult = {
      id: spec.id,
      name: spec.name,
      method: spec.method,
      path: spec.path,
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: spec.skipNote ?? 'Skipped: required auth token not available in this run',
      timestamp,
    };
    printLine(result);
    return result;
  }

  const reqOpts: RequestOptions = { method: spec.method, token: spec.token };
  if (spec.jsonBody !== undefined) reqOpts.jsonBody = spec.jsonBody;
  const outcome = await apiRequest(spec.path, reqOpts);
  outcomeSink?.(outcome);

  let succeeded = outcome.status !== null && outcome.status >= 200 && outcome.status < 300;
  let notes = '';

  if (outcome.networkError) {
    succeeded = false;
    notes = `Network error: ${outcome.networkError}`;
  } else if (succeeded && spec.inspect) {
    const verdict = spec.inspect(outcome);
    succeeded = verdict.ok;
    notes = verdict.notes;
  } else if (!succeeded) {
    notes = `HTTP ${outcome.status}`;
  }
  if (outcome.rateLimited) notes = `${notes} (was rate-limited, succeeded on retry)`.trim();

  const status = classify(spec.expectation, succeeded);
  const result: ProbeResult = {
    id: spec.id,
    name: spec.name,
    method: spec.method,
    path: spec.path,
    status,
    httpStatus: outcome.status,
    latencyMs: outcome.latencyMs,
    responseShape: succeeded ? shapeOf(outcome.body) : null,
    errorBody: succeeded ? null : outcome.body,
    notes,
    timestamp,
  };

  printLine(result);
  await sleep(INTER_PROBE_DELAY_MS);
  return result;
}

export function sectionHeader(title: string): void {
  const bar = '\u2500'.repeat(Math.max(2, 46 - title.length));
  console.log(`\n\u2500\u2500 ${title.toUpperCase()} ${bar}`);
}
