import type { ProbeContext, ProbeResult } from '../types.js';
import { fetchProbe, skipProbe } from '../utils.js';

export async function runBrowseProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.clientCredentialsToken;
  if (!token) {
    return [
      skipProbe('BRW-01', 'New releases (expected fail)', 'GET', '/browse/new-releases', 'No client credentials token'),
      skipProbe('BRW-02', 'Featured playlists (expected fail)', 'GET', '/browse/featured-playlists', 'No client credentials token'),
    ];
  }

  return [
    await fetchProbe({
      id: 'BRW-01',
      name: 'New releases (expected fail)',
      method: 'GET',
      path: '/browse/new-releases',
      token,
      expectFailure: true,
    }),
    await fetchProbe({
      id: 'BRW-02',
      name: 'Featured playlists (expected fail)',
      method: 'GET',
      path: '/browse/featured-playlists',
      token,
      expectFailure: true,
    }),
  ];
}
