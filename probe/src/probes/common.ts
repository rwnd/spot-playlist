import { spotifyFetch } from '../http.js';
import { makeResult, skipResult, statusForExpectedFailure, statusForExpectedSuccess } from '../result.js';
import type { ProbeContext, ProbeResult, ProbeSection } from '../types.js';

interface JsonMap {
  [key: string]: unknown;
}

interface EndpointProbeOptions {
  id: string;
  section: ProbeSection;
  name: string;
  method: string;
  path: string;
  token: string | null;
  body?: unknown;
  expectedStatuses?: number[];
  expectFailure?: boolean;
  successCondition?: (body: JsonMap | null) => boolean;
  notes?: (body: JsonMap | null, httpStatus: number | null) => string;
}

export async function endpointProbe(options: EndpointProbeOptions): Promise<ProbeResult> {
  if (!options.token) {
    return skipResult(
      options.id,
      options.section,
      options.name,
      options.method,
      options.path,
      'Required access token is not available.',
    );
  }

  try {
    const headers: HeadersInit = {
      Authorization: `Bearer ${options.token}`,
      Accept: 'application/json',
    };
    let body: BodyInit | undefined;

    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    const response = await spotifyFetch<JsonMap>(options.path, {
      method: options.method,
      headers,
      body,
    });
    const ok = response.httpStatus >= 200 && response.httpStatus < 300;
    const condition = options.successCondition ? options.successCondition(response.body) : ok;
    const expectedStatuses = options.expectedStatuses ?? [403, 404];
    const status = options.expectFailure
      ? statusForExpectedFailure(ok, response.httpStatus, expectedStatuses, response.rateLimited)
      : statusForExpectedSuccess(ok, condition, response.rateLimited);

    return makeResult({
      id: options.id,
      section: options.section,
      name: options.name,
      method: options.method,
      path: options.path,
      status,
      httpStatus: response.httpStatus,
      latencyMs: response.latencyMs,
      responseShape: ok ? response.responseShape : null,
      errorBody: ok ? null : response.body,
      notes: response.rateLimited
        ? 'Rate limited after one retry.'
        : options.notes?.(response.body, response.httpStatus) ?? defaultNotes(response.body),
    });
  } catch (error) {
    return makeResult({
      id: options.id,
      section: options.section,
      name: options.name,
      method: options.method,
      path: options.path,
      status: 'FAIL_UNEXPECTED',
      notes: `Network error: ${String(error)}`,
    });
  }
}

export function requireUserTokenResults(context: ProbeContext, section: ProbeSection, ids: string[]): ProbeResult[] | null {
  if (context.userToken) {
    return null;
  }

  return ids.map((id) =>
    skipResult(id, section, id, 'GET', 'requires-user-token', 'User token unavailable; run get-token first or omit --headless.'),
  );
}

export function getNestedArray(body: JsonMap | null, path: string[]): unknown[] {
  let cursor: unknown = body;
  for (const key of path) {
    if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) {
      return [];
    }
    cursor = (cursor as JsonMap)[key];
  }

  return Array.isArray(cursor) ? cursor : [];
}

function defaultNotes(body: JsonMap | null): string {
  if (!body) {
    return '';
  }

  const keys = Object.keys(body);
  return keys.length > 0 ? `Top-level keys: ${keys.join(', ')}` : '';
}
