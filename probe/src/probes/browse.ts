import { endpointProbe } from './common.js';
import type { ProbeContext, ProbeResult } from '../types.js';

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  return [
    await endpointProbe({
      id: 'BRW-01',
      section: 'BROWSE',
      name: 'New releases (expected fail)',
      method: 'GET',
      path: '/browse/new-releases',
      token: context.clientToken,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Browse new releases response status=${httpStatus ?? 'none'}.`,
    }),
    await endpointProbe({
      id: 'BRW-02',
      section: 'BROWSE',
      name: 'Featured playlists (expected fail)',
      method: 'GET',
      path: '/browse/featured-playlists',
      token: context.clientToken,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Featured playlists response status=${httpStatus ?? 'none'}.`,
    }),
  ];
}
