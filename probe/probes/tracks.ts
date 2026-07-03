import type { ProbeContext, ProbeResult } from '../types.js';
import { derivedProbe, fetchProbe, skipProbe } from '../utils.js';

export async function runTrackProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.clientCredentialsToken;
  if (!token) {
    return [
      skipProbe('TRK-01', 'Get single track', 'GET', '/tracks/{id}', 'No client credentials token'),
      skipProbe('TRK-02', 'Audio features (expected fail)', 'GET', '/audio-features/{id}', 'No client credentials token'),
      skipProbe('TRK-03', 'Audio analysis (expected fail)', 'GET', '/audio-analysis/{id}', 'No client credentials token'),
      skipProbe('TRK-04', 'Track available_markets field', '—', 'derived from TRK-01', 'No client credentials token'),
    ];
  }

  const results: ProbeResult[] = [];
  const trackId = ctx.config.probeTrackId;

  const trk01 = await fetchProbe({
    id: 'TRK-01',
    name: 'Get single track',
    method: 'GET',
    path: `/tracks/${trackId}`,
    token,
    evaluate: ({ httpStatus, body }) => {
      ctx.state.singleTrack = body as Record<string, unknown>;
      const hasId = !!(body as { id?: string })?.id;
      return {
        status: httpStatus === 200 && hasId ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: hasId ? `track id=${(body as { id: string }).id}` : 'Missing track object',
      };
    },
  });
  results.push(trk01);

  const trk02 = await fetchProbe({
    id: 'TRK-02',
    name: 'Audio features (expected fail)',
    method: 'GET',
    path: `/audio-features/${trackId}`,
    token,
    expectFailure: true,
  });
  results.push(trk02);

  const trk03 = await fetchProbe({
    id: 'TRK-03',
    name: 'Audio analysis (expected fail)',
    method: 'GET',
    path: `/audio-analysis/${trackId}`,
    token,
    expectFailure: true,
  });
  results.push(trk03);

  const track = ctx.state.singleTrack;
  if (!track) {
    results.push(
      derivedProbe('TRK-04', 'Track available_markets field', 'SKIP', 'TRK-01 failed', 'TRK-01'),
    );
  } else {
    const hasMarkets = 'available_markets' in track;
    results.push(
      derivedProbe(
        'TRK-04',
        'Track available_markets field',
        'PASS',
        hasMarkets
          ? `available_markets present (${Array.isArray(track.available_markets) ? (track.available_markets as unknown[]).length : 0} markets)`
          : 'available_markets field absent from track object',
        'TRK-01',
      ),
    );
  }

  return results;
}
