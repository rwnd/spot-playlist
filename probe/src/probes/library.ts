import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runLibraryProbes(
  config: ProbeConfig,
  token: string,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}` };

  // LIB-01: Get saved tracks
  {
    const probeId = 'LIB-01';
    const url = `${BASE}/me/tracks?limit=10`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const items = body['items'];
      const count = Array.isArray(items) ? items.length : 0;

      results.push({
        id: probeId,
        name: 'Get saved tracks',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok ? `${count} saved track(s) returned, total: ${body['total']}` : `Got ${httpStatus}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Get saved tracks',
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

  // LIB-02: Check saved tracks — new unified endpoint (Feb 2026)
  {
    const probeId = 'LIB-02';
    const url = `${BASE}/me/library/contains?ids=${config.trackId}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const httpStatus = res.status;
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = await res.text();
      }

      const isArray = Array.isArray(body);
      results.push({
        id: probeId,
        name: 'Check saved tracks via /me/library/contains (new unified endpoint — Feb 2026)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: res.ok ? null : body,
        notes: res.ok
          ? `Response: ${JSON.stringify(body)} — ${isArray ? 'boolean array (correct shape)' : 'unexpected shape'}`
          : `Expected 200, got ${httpStatus}: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Check saved tracks via /me/library/contains',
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

  // LIB-03: Old check saved tracks — /me/tracks/contains (expect FAIL — removed Feb 2026)
  {
    const probeId = 'LIB-03';
    const url = `${BASE}/me/tracks/contains?ids=${config.trackId}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const httpStatus = res.status;
      let body: unknown;
      try {
        body = await res.json();
      } catch {
        body = await res.text();
      }

      results.push({
        id: probeId,
        name: 'Old check saved tracks via /me/tracks/contains (expect FAIL — removed Feb 2026)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: res.ok ? null : body,
        notes: `Expected 404, got ${httpStatus}: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Old check saved tracks via /me/tracks/contains',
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
