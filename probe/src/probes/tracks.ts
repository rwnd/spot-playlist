import type { ProbeContext } from '../context.js';
import { authHeader, httpRequest, shapeOf } from '../http.js';
import { derivedResult, describeError, runProbe } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

interface SpotifyTrackFull {
  id?: string;
  name?: string;
  available_markets?: string[];
}

async function probeTrk01(ctx: ProbeContext): Promise<{ result: ProbeResult; track: SpotifyTrackFull | null }> {
  const id = 'TRK-01';
  const name = 'Get single track';
  const path = `/tracks/${ctx.config.probeTrackId}`;
  const url = `https://api.spotify.com/v1/tracks/${ctx.config.probeTrackId}`;

  if (!ctx.clientToken) {
    return {
      result: {
        id,
        name,
        method: 'GET',
        path,
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: 'No client credentials token available.',
        timestamp: new Date().toISOString(),
      },
      track: null,
    };
  }

  const http = await httpRequest(url, { headers: authHeader(ctx.clientToken) });
  const body = http.body as SpotifyTrackFull | null;
  const passed = http.ok && Boolean(body?.id && body?.name);

  return {
    result: {
      id,
      name,
      method: 'GET',
      path,
      status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes: passed ? `Fetched "${body?.name}"` : `Expected full track object, got HTTP ${http.httpStatus}`,
      timestamp: new Date().toISOString(),
    },
    track: http.ok ? body : null,
  };
}

function probeTrk04(track: SpotifyTrackFull | null): ProbeResult {
  if (!track) {
    return derivedResult({
      id: 'TRK-04',
      name: 'Track available_markets field',
      path: 'derived from TRK-01',
      status: 'SKIP',
      notes: 'TRK-01 did not return a track.',
    });
  }
  const present = Array.isArray(track.available_markets);
  return derivedResult({
    id: 'TRK-04',
    name: 'Track available_markets field',
    path: 'derived from TRK-01',
    status: 'PASS',
    notes: present
      ? `available_markets present (${track.available_markets?.length} markets)`
      : 'available_markets absent from track object',
  });
}

async function probeTrk02(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'TRK-02',
    name: 'Audio features (expect FAIL)',
    method: 'GET',
    path: `/audio-features/${ctx.config.probeTrackId}`,
    url: `https://api.spotify.com/v1/audio-features/${ctx.config.probeTrackId}`,
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — audio-features is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

async function probeTrk03(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'TRK-03',
    name: 'Audio analysis (expect FAIL)',
    method: 'GET',
    path: `/audio-analysis/${ctx.config.probeTrackId}`,
    url: `https://api.spotify.com/v1/audio-analysis/${ctx.config.probeTrackId}`,
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — audio-analysis is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  const { result: r1, track } = await probeTrk01(ctx);
  const r2 = await probeTrk02(ctx);
  const r3 = await probeTrk03(ctx);
  const r4 = probeTrk04(track);
  return [r1, r2, r3, r4];
}
