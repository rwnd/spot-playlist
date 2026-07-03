import type { ProbeContext, ProbeResult } from '../types.js';
import { fetchProbe, skipProbe } from '../utils.js';

export async function runArtistProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.clientCredentialsToken;
  const artistId = ctx.config.probeArtistId;

  if (!token) {
    return [
      skipProbe('ART-01', 'Get artist', 'GET', '/artists/{id}', 'No client credentials token'),
      skipProbe('ART-02', 'Artist top tracks (expected fail)', 'GET', '/artists/{id}/top-tracks', 'No client credentials token'),
      skipProbe('ART-03', 'Related artists (expected fail)', 'GET', '/artists/{id}/related-artists', 'No client credentials token'),
      skipProbe('ART-04', 'Artist albums', 'GET', '/artists/{id}/albums', 'No client credentials token'),
    ];
  }

  const results: ProbeResult[] = [];

  results.push(
    await fetchProbe({
      id: 'ART-01',
      name: 'Get artist',
      method: 'GET',
      path: `/artists/${artistId}`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const b = body as { genres?: string[]; popularity?: number };
        const ok = httpStatus === 200 && b.genres !== undefined && b.popularity !== undefined;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok
            ? `genres=${b.genres?.length ?? 0}, popularity=${b.popularity}`
            : 'Missing genres or popularity',
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'ART-02',
      name: 'Artist top tracks (expected fail)',
      method: 'GET',
      path: `/artists/${artistId}/top-tracks`,
      token,
      expectFailure: true,
    }),
  );

  results.push(
    await fetchProbe({
      id: 'ART-03',
      name: 'Related artists (expected fail)',
      method: 'GET',
      path: `/artists/${artistId}/related-artists`,
      token,
      expectFailure: true,
    }),
  );

  results.push(
    await fetchProbe({
      id: 'ART-04',
      name: 'Artist albums',
      method: 'GET',
      path: `/artists/${artistId}/albums?limit=10`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const items = (body as { items?: unknown[] })?.items ?? [];
        return {
          status: httpStatus === 200 && items.length >= 1 ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: `${items.length} albums returned`,
        };
      },
    }),
  );

  return results;
}
