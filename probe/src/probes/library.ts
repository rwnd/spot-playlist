import { endpointProbe, getNestedArray } from './common.js';
import { skipResult } from '../result.js';
import type { ProbeContext, ProbeResult } from '../types.js';

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  if (!context.userToken) {
    return [
      skipResult('LIB-01', 'LIBRARY', 'Get saved tracks', 'GET', '/me/tracks?limit=10', 'User token unavailable.'),
      skipResult('LIB-02', 'LIBRARY', 'Check saved tracks (new unified endpoint)', 'GET', '/me/library/contains?ids={id}', 'User token unavailable.'),
      skipResult('LIB-03', 'LIBRARY', 'Old check saved tracks (expected fail)', 'GET', '/me/tracks/contains?ids={id}', 'User token unavailable.'),
    ];
  }

  const trackId = context.shared.searchTrackId ?? context.config.probeTrackId;

  return [
    await endpointProbe({
      id: 'LIB-01',
      section: 'LIBRARY',
      name: 'Get saved tracks',
      method: 'GET',
      path: '/me/tracks?limit=10',
      token: context.userToken,
      successCondition: (body) => Array.isArray(body?.items),
      notes: (body) => `Returned ${getNestedArray(body, ['items']).length} saved tracks.`,
    }),
    await endpointProbe({
      id: 'LIB-02',
      section: 'LIBRARY',
      name: 'Check saved tracks (new unified endpoint)',
      method: 'GET',
      path: `/me/library/contains?ids=${trackId}`,
      token: context.userToken,
      successCondition: (body) => Array.isArray(body),
      notes: (body) => `Boolean array response=${JSON.stringify(body)}.`,
    }),
    await endpointProbe({
      id: 'LIB-03',
      section: 'LIBRARY',
      name: 'Old check saved tracks (expected fail)',
      method: 'GET',
      path: `/me/tracks/contains?ids=${trackId}`,
      token: context.userToken,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Old library contains path response status=${httpStatus ?? 'none'}.`,
    }),
  ];
}
