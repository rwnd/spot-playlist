import type { ProbeResult, ProbeSection, ProbeStatus } from './types.js';

export interface MakeResultInput {
  id: string;
  section: ProbeSection;
  name: string;
  method: string;
  path: string;
  status: ProbeStatus;
  httpStatus?: number | null;
  latencyMs?: number;
  responseShape?: Record<string, string> | null;
  errorBody?: unknown | null;
  notes?: string;
}

export function makeResult(input: MakeResultInput): ProbeResult {
  return {
    id: input.id,
    section: input.section,
    name: input.name,
    method: input.method,
    path: input.path,
    status: input.status,
    httpStatus: input.httpStatus ?? null,
    latencyMs: input.latencyMs ?? 0,
    responseShape: input.responseShape ?? null,
    errorBody: input.errorBody ?? null,
    notes: input.notes ?? '',
    timestamp: new Date().toISOString(),
  };
}

export function skipResult(
  id: string,
  section: ProbeSection,
  name: string,
  method: string,
  path: string,
  notes: string,
): ProbeResult {
  return makeResult({
    id,
    section,
    name,
    method,
    path,
    status: 'SKIP',
    notes,
  });
}

export function statusForExpectedSuccess(
  ok: boolean,
  condition: boolean,
  rateLimited: boolean,
): ProbeStatus {
  if (rateLimited) {
    return 'RATE_LIMITED';
  }

  return ok && condition ? 'PASS' : 'FAIL_UNEXPECTED';
}

export function statusForExpectedFailure(
  ok: boolean,
  httpStatus: number | null,
  expectedStatuses: number[],
  rateLimited: boolean,
): ProbeStatus {
  if (rateLimited) {
    return 'RATE_LIMITED';
  }

  if (httpStatus !== null && expectedStatuses.includes(httpStatus)) {
    return 'FAIL_EXPECTED';
  }

  return ok ? 'PASS_UNEXPECTED' : 'FAIL_UNEXPECTED';
}
