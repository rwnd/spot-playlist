import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';

const BASE = 'https://api.spotify.com/v1';

export async function runRecommendationProbes(
  config: ProbeConfig,
  token: string,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}` };

  // REC-01: Recommendations (expect FAIL — removed Nov 2024)
  {
    const probeId = 'REC-01';
    const url = `${BASE}/recommendations?seed_tracks=${config.trackId}&limit=5`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      results.push({
        id: probeId,
        name: 'Recommendations endpoint (expect FAIL — removed Nov 2024)',
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, false),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: `Expected 403, got ${httpStatus} — full error body: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Recommendations endpoint (expect FAIL)',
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
