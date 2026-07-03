import type { ProbeContext } from '../context.js';
import { describeError, runProbe } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

async function probeBrw01(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'BRW-01',
    name: 'New releases (expect FAIL)',
    method: 'GET',
    path: '/browse/new-releases',
    url: 'https://api.spotify.com/v1/browse/new-releases',
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — new-releases is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

async function probeBrw02(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'BRW-02',
    name: 'Featured playlists (expect FAIL)',
    method: 'GET',
    path: '/browse/featured-playlists',
    url: 'https://api.spotify.com/v1/browse/featured-playlists',
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — featured-playlists is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  return [await probeBrw01(ctx), await probeBrw02(ctx)];
}
