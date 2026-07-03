import type { ProbeContext, ProbeResult } from '../types.js';
import { fetchProbe, skipProbe } from '../utils.js';

export async function runRecommendationProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.clientCredentialsToken;
  if (!token) {
    return [
      skipProbe(
        'REC-01',
        'Recommendations (expected fail)',
        'GET',
        '/recommendations',
        'No client credentials token',
      ),
    ];
  }

  const trackId = ctx.config.probeTrackId;

  return [
    await fetchProbe({
      id: 'REC-01',
      name: 'Recommendations (expected fail)',
      method: 'GET',
      path: `/recommendations?seed_tracks=${trackId}&limit=5`,
      token,
      expectFailure: true,
    }),
  ];
}
