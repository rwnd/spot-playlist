const INTER_REQUEST_DELAY_MS = 200;

export interface HttpResult {
  ok: boolean;
  httpStatus: number | null;
  body: unknown;
  headers: Headers | null;
  latencyMs: number;
  error: string | null;
  rateLimited: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Shared fetch wrapper used by every probe. Applies the RFC's ~5req/sec
 * pacing (200ms before every call) and the single-retry-on-429 policy so
 * individual probe modules don't have to reimplement it.
 */
export async function httpRequest(url: string, init: RequestInit = {}): Promise<HttpResult> {
  await sleep(INTER_REQUEST_DELAY_MS);
  const start = Date.now();

  try {
    let res = await fetch(url, init);

    if (res.status === 429) {
      const retryAfterHeader = res.headers.get('retry-after');
      const retryAfterSec = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : 10;
      console.log(`  \u23f3 429 rate limited on ${url} — waiting ${retryAfterSec}s, retrying once...`);
      await sleep(retryAfterSec * 1000);
      res = await fetch(url, init);
    }

    const latencyMs = Date.now() - start;
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }

    if (res.status === 429) {
      return {
        ok: false,
        httpStatus: 429,
        body,
        headers: res.headers,
        latencyMs,
        error: 'RATE_LIMITED_AFTER_RETRY',
        rateLimited: true,
      };
    }

    return {
      ok: res.ok,
      httpStatus: res.status,
      body,
      headers: res.headers,
      latencyMs,
      error: null,
      rateLimited: false,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus: null,
      body: null,
      headers: null,
      latencyMs: Date.now() - start,
      error: String(err),
      rateLimited: false,
    };
  }
}

export function authHeader(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** Top-level key -> JS type map, used as the `responseShape` documentation field. */
export function shapeOf(body: unknown): Record<string, string> | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([k, v]) => [
      k,
      v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v,
    ]),
  );
}

/**
 * Classifies a probe outcome against what the RFC predicted.
 * expected: 'pass' means we expect this endpoint to work; 'fail' means we
 * expect it to be dead/forbidden (deprecated endpoint).
 */
export function classify(
  expected: 'pass' | 'fail',
  actualSucceeded: boolean,
): 'PASS' | 'FAIL_EXPECTED' | 'FAIL_UNEXPECTED' | 'PASS_UNEXPECTED' {
  if (expected === 'pass') return actualSucceeded ? 'PASS' : 'FAIL_UNEXPECTED';
  return actualSucceeded ? 'PASS_UNEXPECTED' : 'FAIL_EXPECTED';
}
