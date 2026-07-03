import type { ProbeContext } from '../context.js';
import { describeError, runProbe } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  const url = `https://api.spotify.com/v1/recommendations?${new URLSearchParams({
    seed_tracks: ctx.config.probeTrackId,
    limit: '5',
  })}`;

  const result = await runProbe({
    id: 'REC-01',
    name: 'Recommendations (expect FAIL)',
    method: 'GET',
    path: `/recommendations?seed_tracks=${ctx.config.probeTrackId}&limit=5`,
    url,
    token: ctx.clientToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? 'Unexpectedly succeeded — recommendations is back!'
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });

  return [result];
}
