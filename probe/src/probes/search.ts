import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus, probeRequest } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runSearchProbes(
  config: ProbeConfig,
  token: string,
): Promise<{ results: ProbeResult[]; previewUrlCoverage: number; searchResultCap: number }> {
  const results: ProbeResult[] = [];
  let previewUrlCoverage = -1;
  let searchResultCap = -1;

  const headers = { Authorization: `Bearer ${token}` };

  async function probe(
    id: string,
    name: string,
    url: string,
    expectedPass: boolean,
    assess: (body: Record<string, unknown>, status: number) => { notes: string; override?: import('../types.js').ProbeStatus },
  ): Promise<void> {
    const start = Date.now();
    try {
      const { res, rateLimited, retryAfterMs } = await probeRequest(url, { headers });

      if (rateLimited) {
        console.log(`  ⚠ ${id} rate limited, waiting ${retryAfterMs}ms...`);
        await delay(retryAfterMs);
        // one retry
        const retry = await probeRequest(url, { headers });
        if (retry.rateLimited) {
          results.push({
            id, name, method: 'GET', path: url,
            status: 'RATE_LIMITED',
            httpStatus: 429,
            latencyMs: Date.now() - start,
            responseShape: null, errorBody: null,
            notes: 'Rate limited on retry — probe skipped',
            timestamp: new Date().toISOString(),
          });
          return;
        }
        // fall through with retry response
        const body = (await retry.res.json()) as Record<string, unknown>;
        const httpStatus = retry.res.status;
        const { notes, override } = assess(body, httpStatus);
        const status = override ?? classifyStatus(httpStatus, expectedPass);
        results.push({
          id, name, method: 'GET', path: url,
          status,
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: retry.res.ok ? shapeOf(body) : null,
          errorBody: retry.res.ok ? null : body,
          notes,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const { notes, override } = assess(body, httpStatus);
      const status = override ?? classifyStatus(httpStatus, expectedPass);

      results.push({
        id, name, method: 'GET', path: url,
        status,
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id, name, method: 'GET', path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null, errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  // SRCH-01: Basic track search
  await probe(
    'SRCH-01', 'Basic track search',
    `${BASE}/search?q=bohemian+rhapsody&type=track&limit=10`,
    true,
    (body) => {
      const items = (body['tracks'] as Record<string, unknown>)?.['items'];
      const count = Array.isArray(items) ? items.length : 0;

      // SRCH-08: Preview URL presence (derived from SRCH-01)
      if (Array.isArray(items) && items.length > 0) {
        const withPreview = (items as Record<string, unknown>[]).filter(
          t => t['preview_url'] !== null && t['preview_url'] !== undefined
        ).length;
        previewUrlCoverage = withPreview / items.length;
      }

      return { notes: `Returned ${count} tracks` };
    },
  );

  // SRCH-02: Search result cap — send limit=50, check actual returned
  await probe(
    'SRCH-02', 'Search result cap (limit=50)',
    `${BASE}/search?q=love&type=track&limit=50`,
    true,
    (body) => {
      const items = (body['tracks'] as Record<string, unknown>)?.['items'];
      const count = Array.isArray(items) ? items.length : 0;
      searchResultCap = count;
      const capConfirmed = count <= 10;
      return {
        notes: `limit=50 → actual=${count} ${capConfirmed ? '(CAP CONFIRMED: ≤10)' : '(no cap observed)'}`,
      };
    },
  );

  // SRCH-03: Search pagination
  await probe(
    'SRCH-03', 'Search pagination (offset=10)',
    `${BASE}/search?q=love&type=track&limit=10&offset=10`,
    true,
    (body) => {
      const items = (body['tracks'] as Record<string, unknown>)?.['items'];
      const count = Array.isArray(items) ? items.length : 0;
      return { notes: `Returned ${count} tracks at offset=10` };
    },
  );

  // SRCH-04: Search by ISRC
  await probe(
    'SRCH-04', 'Search by ISRC',
    `${BASE}/search?q=isrc:${config.trackIsrc}&type=track`,
    true,
    (body) => {
      const items = (body['tracks'] as Record<string, unknown>)?.['items'];
      const count = Array.isArray(items) ? items.length : 0;
      return { notes: `ISRC ${config.trackIsrc} → ${count} result(s)` };
    },
  );

  // SRCH-05: Artist search
  await probe(
    'SRCH-05', 'Artist search',
    `${BASE}/search?q=radiohead&type=artist`,
    true,
    (body) => {
      const items = (body['artists'] as Record<string, unknown>)?.['items'];
      const first = Array.isArray(items) && items.length > 0
        ? (items[0] as Record<string, unknown>)
        : null;
      const hasFields = first && first['id'] && Array.isArray(first['genres']);
      return { notes: hasFields ? `First artist: ${first?.['name']}, genres: ${(first?.['genres'] as string[]).slice(0,3).join(', ')}` : 'No artist results or missing fields' };
    },
  );

  // SRCH-06: Multi-type search
  await probe(
    'SRCH-06', 'Multi-type search (track,album,artist)',
    `${BASE}/search?q=ok+computer&type=track,album,artist`,
    true,
    (body) => {
      const hasAll = ['tracks', 'albums', 'artists'].every(k => k in body);
      const counts = ['tracks', 'albums', 'artists']
        .map(k => {
          const items = (body[k] as Record<string, unknown>)?.['items'];
          return `${k}:${Array.isArray(items) ? items.length : 0}`;
        })
        .join(', ');
      return { notes: `${hasAll ? 'All 3 keys present' : 'Missing keys'} — ${counts}` };
    },
  );

  // SRCH-07: Market filter
  await probe(
    'SRCH-07', 'Market filter (IN)',
    `${BASE}/search?q=radiohead&type=track&market=IN`,
    true,
    (body) => {
      const items = (body['tracks'] as Record<string, unknown>)?.['items'];
      const count = Array.isArray(items) ? items.length : 0;
      return { notes: `market=IN returned ${count} tracks` };
    },
  );

  // SRCH-08: Preview URL presence (derived from SRCH-01 result)
  results.push({
    id: 'SRCH-08',
    name: 'Preview URL presence (derived from SRCH-01)',
    method: '',
    path: 'derived from SRCH-01',
    status: previewUrlCoverage >= 0 ? 'PASS' : 'SKIP',
    httpStatus: null,
    latencyMs: 0,
    responseShape: null,
    errorBody: null,
    notes: previewUrlCoverage >= 0
      ? `preview_url coverage: ${(previewUrlCoverage * 100).toFixed(0)}% of SRCH-01 results`
      : 'SRCH-01 did not return results',
    timestamp: new Date().toISOString(),
  });

  return { results, previewUrlCoverage: previewUrlCoverage >= 0 ? previewUrlCoverage : 0, searchResultCap };
}
