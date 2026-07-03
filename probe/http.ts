// Overridable so the probe pipeline itself can be exercised against a local
// mock (e.g. in CI) — real runs never set these.
export const API_BASE = process.env.SPOTIFY_API_BASE ?? 'https://api.spotify.com/v1';
export const ACCOUNTS_BASE = process.env.SPOTIFY_ACCOUNTS_BASE ?? 'https://accounts.spotify.com';

/** Delay between probe calls — ~5 req/s keeps well clear of rate limits (RFC-001 §6.6). */
export const INTER_PROBE_DELAY_MS = 200;

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface HttpOutcome {
  /** null on network-level failure (DNS, timeout, connection refused). */
  status: number | null;
  /** Parsed JSON body, raw text if not JSON, or null for empty bodies / network failure. */
  body: unknown;
  latencyMs: number;
  networkError: string | null;
  rateLimited: boolean;
}

export interface RequestOptions {
  method?: string;
  token: string;
  jsonBody?: unknown;
}

/**
 * Raw HTTP against the Spotify API — deliberately no SDK/axios so nothing
 * abstracts away or retries over the exact responses we are here to observe.
 *
 * Handles exactly one thing beyond the raw call: on 429 it waits Retry-After
 * (default 10s) and retries once (RFC-001 §6.6).
 */
export async function apiRequest(path: string, opts: RequestOptions): Promise<HttpOutcome> {
  const url = path.startsWith('http') ? path : `${API_BASE}${path}`;
  let rateLimited = false;

  for (let attempt = 0; attempt < 2; attempt++) {
    const start = Date.now();
    let res: Response;
    try {
      res = await fetch(url, {
        method: opts.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${opts.token}`,
          ...(opts.jsonBody !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: opts.jsonBody !== undefined ? JSON.stringify(opts.jsonBody) : undefined,
      });
    } catch (err) {
      return {
        status: null,
        body: null,
        latencyMs: Date.now() - start,
        networkError: String(err),
        rateLimited,
      };
    }

    if (res.status === 429 && attempt === 0) {
      rateLimited = true;
      const retryAfter = Number(res.headers.get('Retry-After')) || 10;
      console.log(`    ⏳ 429 received — waiting ${retryAfter}s, retrying once...`);
      await sleep(retryAfter * 1000);
      continue;
    }

    const latencyMs = Date.now() - start;
    const text = await res.text();
    let body: unknown = null;
    if (text.length > 0) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    return { status: res.status, body, latencyMs, networkError: null, rateLimited };
  }

  // unreachable, but satisfies the compiler
  return { status: null, body: null, latencyMs: 0, networkError: 'retry exhausted', rateLimited };
}

/** Top-level keys of a response body mapped to their JS types — response-shape documentation. */
export function shapeOf(body: unknown): Record<string, string> | null {
  if (body === null || typeof body !== 'object') return null;
  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([k, v]) => [
      k,
      Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v,
    ]),
  );
}
