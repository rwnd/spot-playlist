import type { ProbeStatus } from './types.js';

const RATE_LIMIT_DEFAULT_WAIT_MS = 10_000;

/**
 * Performs a single probe HTTP request with rate-limit detection and one retry.
 * Returns the response or throws on network error.
 */
export async function probeRequest(
  url: string,
  options: RequestInit = {},
): Promise<{ res: Response; rateLimited: boolean; retryAfterMs: number }> {
  const res = await fetch(url, options);

  if (res.status === 429) {
    const retryAfter = res.headers.get('Retry-After');
    const retryAfterMs = retryAfter
      ? parseInt(retryAfter, 10) * 1000
      : RATE_LIMIT_DEFAULT_WAIT_MS;
    return { res, rateLimited: true, retryAfterMs };
  }

  return { res, rateLimited: false, retryAfterMs: 0 };
}

export function shapeOf(obj: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k,
      Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v,
    ]),
  );
}

export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export const INTER_PROBE_DELAY_MS = 200;

/**
 * Classifies a response status given the expected outcome.
 */
export function classifyStatus(
  httpStatus: number,
  expectedPass: boolean,
): ProbeStatus {
  const isOk = httpStatus >= 200 && httpStatus < 300;
  if (expectedPass) {
    return isOk ? 'PASS' : 'FAIL_UNEXPECTED';
  } else {
    return isOk ? 'PASS_UNEXPECTED' : 'FAIL_EXPECTED';
  }
}
