import type { ProbeResult, ProbeStatus } from './types.js';
import { SPOTIFY_API_BASE } from './types.js';

export function describeResponseShape(body: unknown): Record<string, string> | null {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return null;
  }
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([k, v]) => [
      k,
      Array.isArray(v) ? 'array' : typeof v,
    ]),
  );
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface FetchProbeOptions {
  id: string;
  name: string;
  method: string;
  path: string;
  token: string;
  expectedStatus?: number;
  expectFailure?: boolean;
  body?: unknown;
  evaluate?: (args: {
    httpStatus: number;
    body: unknown;
    responseShape: Record<string, string> | null;
  }) => { status: ProbeStatus; notes: string };
}

export async function fetchProbe(options: FetchProbeOptions): Promise<ProbeResult> {
  const start = Date.now();
  const url = options.path.startsWith('http')
    ? options.path
    : `${SPOTIFY_API_BASE}${options.path}`;

  let httpStatus: number | null = null;
  let responseShape: Record<string, string> | null = null;
  let errorBody: unknown = null;
  let status: ProbeStatus = 'FAIL_UNEXPECTED';
  let notes = '';

  const headers: Record<string, string> = {
    Authorization: `Bearer ${options.token}`,
  };

  const fetchOptions: RequestInit = { method: options.method, headers };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    fetchOptions.body = JSON.stringify(options.body);
  }

  try {
    let res = await fetch(url, fetchOptions);
    httpStatus = res.status;

    if (res.status === 429) {
      const retryAfter = parseInt(res.headers.get('Retry-After') ?? '10', 10);
      await delay(retryAfter * 1000);
      res = await fetch(url, fetchOptions);
      httpStatus = res.status;
      if (res.status === 429) {
        return {
          id: options.id,
          name: options.name,
          method: options.method,
          path: options.path,
          status: 'SKIP',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: { error: 'Rate limited after retry' },
          notes: `Rate limited (429), retried after ${retryAfter}s — still blocked`,
          timestamp: new Date().toISOString(),
        };
      }
    }

    const body = await res.json().catch(() => null);

    if (options.evaluate) {
      responseShape = describeResponseShape(body);
      const result = options.evaluate({ httpStatus: res.status, body, responseShape });
      status = result.status;
      notes = result.notes;
      if (!res.ok) errorBody = body;
    } else if (options.expectFailure) {
      errorBody = body;
      responseShape = describeResponseShape(body);
      if (!res.ok) {
        status = 'FAIL_EXPECTED';
        notes = `Expected failure, got ${res.status}`;
      } else {
        status = 'PASS_UNEXPECTED';
        notes = 'Expected failure but endpoint returned success';
      }
    } else {
      responseShape = describeResponseShape(body);
      if (res.ok) {
        status = 'PASS';
        notes = options.expectedStatus
          ? `HTTP ${res.status} (expected ${options.expectedStatus})`
          : `HTTP ${res.status}`;
      } else {
        errorBody = body;
        status = 'FAIL_UNEXPECTED';
        notes = `Expected success, got ${res.status}`;
      }
    }
  } catch (err) {
    notes = `Network error: ${String(err)}`;
    status = 'FAIL_UNEXPECTED';
  }

  return {
    id: options.id,
    name: options.name,
    method: options.method,
    path: options.path,
    status,
    httpStatus,
    latencyMs: Date.now() - start,
    responseShape,
    errorBody,
    notes,
    timestamp: new Date().toISOString(),
  };
}

export function skipProbe(
  id: string,
  name: string,
  method: string,
  path: string,
  reason: string,
): ProbeResult {
  return {
    id,
    name,
    method,
    path,
    status: 'SKIP',
    httpStatus: null,
    latencyMs: 0,
    responseShape: null,
    errorBody: null,
    notes: reason,
    timestamp: new Date().toISOString(),
  };
}

export function derivedProbe(
  id: string,
  name: string,
  status: ProbeStatus,
  notes: string,
  sourceId?: string,
): ProbeResult {
  return {
    id,
    name,
    method: '—',
    path: sourceId ? `derived from ${sourceId}` : '—',
    status,
    httpStatus: null,
    latencyMs: 0,
    responseShape: null,
    errorBody: null,
    notes,
    timestamp: new Date().toISOString(),
  };
}
