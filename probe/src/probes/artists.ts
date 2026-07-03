import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runArtistProbes(
  config: ProbeConfig,
  token: string,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}` };
  const artistId = config.artistId;

  // ART-01: Get artist
  {
    const probeId = 'ART-01';
    const url = `${BASE}/artists/${artistId}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const hasGenres = Array.isArray(body['genres']);
      const hasPopularity = typeof body['popularity'] === 'number';

      results.push({
        id: probeId,
        name: 'Get artist',
        method: 'GET',
        path: url,
        status: res.ok && hasGenres && hasPopularity ? 'PASS' : (res.ok ? 'FAIL_UNEXPECTED' : classifyStatus(httpStatus, true)),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok
          ? `"${body['name']}" — genres: [${(body['genres'] as string[]).slice(0, 3).join(', ')}], popularity: ${body['popularity']}`
          : `Expected 200 + genres + popularity, got ${httpStatus}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Get artist',
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  // ART-02: Artist top tracks (expect FAIL — removed Feb 2026)
  {
    const probeId = 'ART-02';
    const url = `${BASE}/artists/${artistId}/top-tracks`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      results.push({
        id: probeId,
        name: 'Artist top tracks (expect FAIL — removed Feb 2026)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: `Expected 404, got ${httpStatus} — ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Artist top tracks (expect FAIL)',
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  // ART-03: Related artists (expect FAIL — removed Nov 2024)
  {
    const probeId = 'ART-03';
    const url = `${BASE}/artists/${artistId}/related-artists`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      results.push({
        id: probeId,
        name: 'Related artists (expect FAIL — removed Nov 2024)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: `Expected 403/404, got ${httpStatus} — ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Related artists (expect FAIL)',
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  // ART-04: Artist albums
  {
    const probeId = 'ART-04';
    const url = `${BASE}/artists/${artistId}/albums?limit=10`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const items = body['items'];
      const count = Array.isArray(items) ? items.length : 0;

      results.push({
        id: probeId,
        name: 'Artist albums',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok ? `${count} albums returned` : `Expected 200, got ${httpStatus}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Artist albums',
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  return results;
}
