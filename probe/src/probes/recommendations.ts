import { endpointProbe } from './common.js';
import type { ProbeContext, ProbeResult } from '../types.js';

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  const trackId = context.shared.searchTrackId ?? context.config.probeTrackId;

  return [
    await endpointProbe({
      id: 'REC-01',
      section: 'RECOMMENDATIONS',
      name: 'Recommendations (expected fail)',
      method: 'GET',
      path: `/recommendations?seed_tracks=${trackId}&limit=5`,
      token: context.clientToken,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Removed recommendations endpoint response status=${httpStatus ?? 'none'}.`,
    }),
  ];
}
