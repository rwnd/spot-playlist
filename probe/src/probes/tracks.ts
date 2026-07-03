import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runTrackProbes(
  config: ProbeConfig,
  token: string,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}` };
  const id = config.trackId;

  // TRK-01: Get single track
  {
    const probeId = 'TRK-01';
    const url = `${BASE}/tracks/${id}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const hasAvailableMarkets = 'available_markets' in body;

      results.push({
        id: probeId,
        name: 'Get single track',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok
          ? `Track: "${body['name']}" by ${((body['artists'] as Record<string, unknown>[])?.[0]?.['name']) ?? 'unknown'}; available_markets: ${hasAvailableMarkets ? 'PRESENT' : 'ABSENT'}`
          : `Got ${httpStatus}`,
        timestamp: new Date().toISOString(),
      });

      // TRK-04: available_markets field (derived)
      results.push({
        id: 'TRK-04',
        name: 'Track available_markets field presence (derived from TRK-01)',
        method: '',
        path: 'derived from TRK-01',
        status: res.ok ? 'PASS' : 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: `available_markets field is ${hasAvailableMarkets ? 'PRESENT' : 'ABSENT'} in track object`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Get single track',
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
      results.push({
        id: 'TRK-04',
        name: 'Track available_markets field presence',
        method: '',
        path: 'derived from TRK-01',
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: 'Skipped: TRK-01 failed',
        timestamp: new Date().toISOString(),
      });
    }
  }
  await delay(INTER_PROBE_DELAY_MS);

  // TRK-02: Audio features (expect FAIL — removed Nov 2024)
  {
    const probeId = 'TRK-02';
    const url = `${BASE}/audio-features/${id}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const isOk = res.ok;

      results.push({
        id: probeId,
        name: 'Audio features (expect FAIL — removed Nov 2024)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: isOk ? shapeOf(body) : null,
        errorBody: isOk ? null : body,
        notes: `Expected 403/404, got ${httpStatus} — error body: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Audio features (expect FAIL)',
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
  }
  await delay(INTER_PROBE_DELAY_MS);

  // TRK-03: Audio analysis (expect FAIL — removed Nov 2024)
  {
    const probeId = 'TRK-03';
    const url = `${BASE}/audio-analysis/${id}`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const isOk = res.ok;

      results.push({
        id: probeId,
        name: 'Audio analysis (expect FAIL — removed Nov 2024)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: isOk ? shapeOf(body) : null,
        errorBody: isOk ? null : body,
        notes: `Expected 403/404, got ${httpStatus} — error body: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Audio analysis (expect FAIL)',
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
  }
  await delay(INTER_PROBE_DELAY_MS);

  return results;
}
