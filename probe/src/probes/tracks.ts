import { endpointProbe } from './common.js';
import type { ProbeContext, ProbeResult } from '../types.js';

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  const token = context.clientToken;
  const trackId = context.shared.searchTrackId ?? context.config.probeTrackId;
  const results: ProbeResult[] = [];

  results.push(
    await endpointProbe({
      id: 'TRK-01',
      section: 'TRACKS',
      name: 'Get single track',
      method: 'GET',
      path: `/tracks/${trackId}`,
      token,
      successCondition: (body) => Boolean(body?.id && body.name && body.artists),
      notes: (body) => `Track=${String(body?.name ?? 'unknown')}; available_markets=${Array.isArray(body?.available_markets) ? 'present' : 'absent'}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'TRK-02',
      section: 'TRACKS',
      name: 'Audio features (expected fail)',
      method: 'GET',
      path: `/audio-features/${trackId}`,
      token,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Deprecated endpoint response status=${httpStatus ?? 'none'}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'TRK-03',
      section: 'TRACKS',
      name: 'Audio analysis (expected fail)',
      method: 'GET',
      path: `/audio-analysis/${trackId}`,
      token,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Deprecated endpoint response status=${httpStatus ?? 'none'}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'TRK-04',
      section: 'TRACKS',
      name: 'Track available_markets field',
      method: 'GET',
      path: `/tracks/${trackId}`,
      token,
      successCondition: (body) => Array.isArray(body?.available_markets),
      notes: (body) => `available_markets=${Array.isArray(body?.available_markets) ? `present (${body.available_markets.length})` : 'absent'}.`,
    }),
  );

  return results;
}
