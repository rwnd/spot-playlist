import { authHeader, classify, httpRequest, shapeOf, type HttpResult } from './http.js';
import type { ProbeResult, ProbeStatus } from './types.js';

function nowIso(): string {
  return new Date().toISOString();
}

export function skipResult(id: string, name: string, method: string, path: string, reason: string): ProbeResult {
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
    timestamp: nowIso(),
  };
}

export function derivedResult(params: {
  id: string;
  name: string;
  path: string;
  status: ProbeStatus;
  notes: string;
}): ProbeResult {
  return {
    id: params.id,
    name: params.name,
    method: '—',
    path: params.path,
    status: params.status,
    httpStatus: null,
    latencyMs: 0,
    responseShape: null,
    errorBody: null,
    notes: params.notes,
    timestamp: nowIso(),
  };
}

export interface RunProbeParams {
  id: string;
  name: string;
  method: string;
  /** Human-readable path for the report/docs — may include query string. */
  path: string;
  url: string;
  token: string | null;
  init?: RequestInit;
  /** Do we predict this endpoint to work ('pass') or to be dead/forbidden ('fail')? */
  expected: 'pass' | 'fail';
  tokenMissingReason?: string;
  /** Inspect the raw HTTP result and decide pass/fail + a human note. Defaults to "did the HTTP call succeed". */
  evaluate?: (http: HttpResult) => { passed: boolean; notes: string };
}

/** Shared runner for the common "hit one endpoint, classify against prediction" probe shape. */
export async function runProbe(params: RunProbeParams): Promise<ProbeResult> {
  const { id, name, method, path, url, token, init, expected, evaluate } = params;

  if (token === null) {
    return skipResult(id, name, method, path, params.tokenMissingReason ?? 'No access token available.');
  }

  const headers = { ...(init?.headers ?? {}), ...authHeader(token) };
  const http = await httpRequest(url, { ...init, headers });

  const evalResult = evaluate
    ? evaluate(http)
    : { passed: http.ok, notes: http.ok ? `HTTP ${http.httpStatus}` : `HTTP ${http.httpStatus}: ${describeError(http)}` };

  const status = classify(expected, evalResult.passed);

  return {
    id,
    name,
    method,
    path,
    status,
    httpStatus: http.httpStatus,
    latencyMs: http.latencyMs,
    responseShape: shapeOf(http.body),
    errorBody: http.ok ? null : http.body,
    notes: evalResult.notes,
    timestamp: nowIso(),
  };
}

export function describeError(http: HttpResult): string {
  if (http.error) return http.error;
  const body = http.body as { error?: { message?: string } | string } | null;
  if (body && typeof body === 'object' && body.error) {
    return typeof body.error === 'string' ? body.error : (body.error.message ?? JSON.stringify(body.error));
  }
  return typeof http.body === 'string' ? http.body : JSON.stringify(http.body);
}
