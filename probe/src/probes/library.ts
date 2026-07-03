import { skipReasonForMissingUserToken, type ProbeContext } from '../context.js';
import { describeError, runProbe } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

async function probeLib01(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'LIB-01',
    name: 'Get saved tracks',
    method: 'GET',
    path: '/me/tracks?limit=10',
    url: 'https://api.spotify.com/v1/me/tracks?limit=10',
    token: ctx.userToken,
    tokenMissingReason: skipReasonForMissingUserToken(),
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as { items?: unknown[] } | null)?.items;
      return { passed: http.ok && Array.isArray(items), notes: `Returned ${items?.length ?? 0} saved tracks` };
    },
  });
}

async function probeLib02(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `https://api.spotify.com/v1/me/library/contains?${new URLSearchParams({ ids: ctx.config.probeTrackId })}`;
  return runProbe({
    id: 'LIB-02',
    name: 'Check saved tracks (new unified endpoint)',
    method: 'GET',
    path: `/me/library/contains?ids=${ctx.config.probeTrackId}`,
    url,
    token: ctx.userToken,
    tokenMissingReason: skipReasonForMissingUserToken(),
    expected: 'pass',
    evaluate: (http) => {
      const passed = http.ok && Array.isArray(http.body);
      return {
        passed,
        notes: passed
          ? `Returned boolean array: ${JSON.stringify(http.body)}`
          : `Endpoint not available as documented: HTTP ${http.httpStatus} — ${describeError(http)}`,
      };
    },
  });
}

async function probeLib03(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `https://api.spotify.com/v1/me/tracks/contains?${new URLSearchParams({ ids: ctx.config.probeTrackId })}`;
  return runProbe({
    id: 'LIB-03',
    name: 'Old check saved tracks (expect FAIL)',
    method: 'GET',
    path: `/me/tracks/contains?ids=${ctx.config.probeTrackId}`,
    url,
    token: ctx.userToken,
    tokenMissingReason: skipReasonForMissingUserToken(),
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok
        ? `Old path still live — returned ${JSON.stringify(http.body)}`
        : `Confirmed dead: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  return [await probeLib01(ctx), await probeLib02(ctx), await probeLib03(ctx)];
}
