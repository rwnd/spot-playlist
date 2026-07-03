import type { ProbeContext, ProbeResult } from '../types.js';
import { fetchProbe, skipProbe } from '../utils.js';

export async function runLibraryProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.userToken;
  if (!token) {
    return [
      skipProbe('LIB-01', 'Get saved tracks', 'GET', '/me/tracks', 'No user token — PKCE auth required'),
      skipProbe('LIB-02', 'Check saved tracks (unified endpoint)', 'GET', '/me/library/contains', 'No user token'),
      skipProbe('LIB-03', 'Old check saved tracks (expected fail)', 'GET', '/me/tracks/contains', 'No user token'),
    ];
  }

  const trackId = ctx.config.probeTrackId;
  const results: ProbeResult[] = [];

  results.push(
    await fetchProbe({
      id: 'LIB-01',
      name: 'Get saved tracks',
      method: 'GET',
      path: '/me/tracks?limit=10',
      token,
      evaluate: ({ httpStatus, body }) => {
        const items = (body as { items?: unknown[] })?.items;
        const ok = httpStatus === 200 && Array.isArray(items);
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `${items.length} saved tracks` : 'Expected items array',
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'LIB-02',
      name: 'Check saved tracks (unified endpoint)',
      method: 'GET',
      path: `/me/library/contains?ids=${trackId}`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const ok = httpStatus === 200 && Array.isArray(body);
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `boolean array: ${JSON.stringify(body)}` : 'Expected boolean array',
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'LIB-03',
      name: 'Old check saved tracks (expected fail)',
      method: 'GET',
      path: `/me/tracks/contains?ids=${trackId}`,
      token,
      expectFailure: true,
    }),
  );

  return results;
}
