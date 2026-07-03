import { endpointProbe, getNestedArray } from './common.js';
import type { ProbeContext, ProbeResult } from '../types.js';

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  const token = context.clientToken;
  const artistId = context.shared.searchArtistId ?? context.config.probeArtistId;
  const results: ProbeResult[] = [];

  results.push(
    await endpointProbe({
      id: 'ART-01',
      section: 'ARTISTS',
      name: 'Get artist',
      method: 'GET',
      path: `/artists/${artistId}`,
      token,
      successCondition: (body) => Boolean(body?.id && Array.isArray(body.genres) && typeof body.popularity === 'number'),
      notes: (body) => `Artist=${String(body?.name ?? 'unknown')}; genres=${Array.isArray(body?.genres) ? body.genres.length : 0}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'ART-02',
      section: 'ARTISTS',
      name: 'Artist top tracks (expected fail)',
      method: 'GET',
      path: `/artists/${artistId}/top-tracks`,
      token,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Deprecated endpoint response status=${httpStatus ?? 'none'}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'ART-03',
      section: 'ARTISTS',
      name: 'Related artists (expected fail)',
      method: 'GET',
      path: `/artists/${artistId}/related-artists`,
      token,
      expectFailure: true,
      expectedStatuses: [403, 404],
      notes: (_body, httpStatus) => `Deprecated endpoint response status=${httpStatus ?? 'none'}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'ART-04',
      section: 'ARTISTS',
      name: 'Artist albums',
      method: 'GET',
      path: `/artists/${artistId}/albums?limit=10`,
      token,
      successCondition: (body) => getNestedArray(body, ['items']).length > 0,
      notes: (body) => `Returned ${getNestedArray(body, ['items']).length} albums.`,
    }),
  );

  return results;
}
