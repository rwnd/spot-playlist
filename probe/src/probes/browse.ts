import type { ProbeResult } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runBrowseProbes(token: string): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}` };

  // BRW-01: New releases (expect FAIL — removed Feb 2026)
  {
    const probeId = 'BRW-01';
    const url = `${BASE}/browse/new-releases`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      results.push({
        id: probeId,
        name: 'Browse new releases (expect FAIL — removed Feb 2026)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: `Expected 404, got ${httpStatus}: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Browse new releases (expect FAIL)',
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

  // BRW-02: Featured playlists (expect FAIL — removed Nov 2024)
  {
    const probeId = 'BRW-02';
    const url = `${BASE}/browse/featured-playlists`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      results.push({
        id: probeId,
        name: 'Browse featured playlists (expect FAIL — removed Nov 2024)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: `Expected 403, got ${httpStatus}: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Browse featured playlists (expect FAIL)',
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
