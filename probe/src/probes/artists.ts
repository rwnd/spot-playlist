import type { ProbeContext } from '../context.js';
import { describeError, runProbe } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

const BASE = 'https://api.spotify.com/v1/artists';

async function probeArt01(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'ART-01',
    name: 'Get artist',
    method: 'GET',
    path: `/artists/${ctx.config.probeArtistId}`,
    url: `${BASE}/${ctx.config.probeArtistId}`,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const body = http.body as { genres?: unknown; popularity?: unknown } | null;
      const passed = http.ok && Array.isArray(body?.genres) && typeof body?.popularity === 'number';
      return { passed, notes: passed ? 'genres/popularity present' : `Missing genres/popularity (HTTP ${http.httpStatus})` };
    },
  });
}

async function probeArt02(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'ART-02',
    name: 'Artist top tracks (expect FAIL)',
    method: 'GET',
    path: `/artists/${ctx.config.probeArtistId}/top-tracks`,
    url: `${BASE}/${ctx.config.probeArtistId}/top-tracks`,
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — top-tracks is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

async function probeArt03(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'ART-03',
    name: 'Related artists (expect FAIL)',
    method: 'GET',
    path: `/artists/${ctx.config.probeArtistId}/related-artists`,
    url: `${BASE}/${ctx.config.probeArtistId}/related-artists`,
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — related-artists is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

async function probeArt04(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'ART-04',
    name: 'Artist albums',
    method: 'GET',
    path: `/artists/${ctx.config.probeArtistId}/albums?limit=10`,
    url: `${BASE}/${ctx.config.probeArtistId}/albums?limit=10`,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as { items?: unknown[] } | null)?.items ?? [];
      return { passed: http.ok && items.length > 0, notes: `Returned ${items.length} albums` };
    },
  });
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  return [await probeArt01(ctx), await probeArt02(ctx), await probeArt03(ctx), await probeArt04(ctx)];
}
