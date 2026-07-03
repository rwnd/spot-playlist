import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

/** TRK-01..04 — track metadata + confirmation that audio-features/analysis are dead. */
export const tracksSuite: ProbeSuite = {
  category: 'tracks',
  title: 'Tracks',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.appToken;
    const id = ctx.cfg.probeTrackId;
    const results: ProbeResult[] = [];

    // TRK-01 — full track object (also feeds TRK-04)
    results.push(
      await runProbe({
        id: 'TRK-01',
        name: 'Get single track',
        method: 'GET',
        path: `/tracks/${id}`,
        expectation: 'pass',
        token,
        inspect: (o) => {
          const body = o.body as Record<string, unknown>;
          ctx.artifacts.trackBody = body;
          const name = String(body.name ?? '?');
          const artists = Array.isArray(body.artists)
            ? (body.artists as Array<{ name?: string }>).map((a) => a.name).join(', ')
            : '?';
          return { ok: 'id' in body && 'name' in body, notes: `"${name}" — ${artists}` };
        },
      }),
    );

    // TRK-02 — audio features: removed for new apps Nov 2024, expect 403/404
    results.push(
      await runProbe({
        id: 'TRK-02',
        name: 'Audio features (expected fail)',
        method: 'GET',
        path: `/audio-features/${id}`,
        expectation: 'fail',
        token,
      }),
    );

    // TRK-03 — audio analysis: removed for new apps Nov 2024, expect 403/404
    results.push(
      await runProbe({
        id: 'TRK-03',
        name: 'Audio analysis (expected fail)',
        method: 'GET',
        path: `/audio-analysis/${id}`,
        expectation: 'fail',
        token,
      }),
    );

    // TRK-04 — available_markets presence, derived from TRK-01 (no HTTP call)
    const trackBody = ctx.artifacts.trackBody;
    const hasMarkets = trackBody !== undefined && 'available_markets' in trackBody;
    const marketCount =
      hasMarkets && Array.isArray(trackBody.available_markets) ? trackBody.available_markets.length : null;
    const r4: ProbeResult = {
      id: 'TRK-04',
      name: 'available_markets field presence',
      method: '—',
      path: 'derived from TRK-01',
      status: trackBody === undefined ? 'SKIP' : 'PASS',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes:
        trackBody === undefined
          ? 'Skipped: TRK-01 did not return a body'
          : hasMarkets
            ? `available_markets present (${marketCount} markets)`
            : 'available_markets ABSENT from track object — document for market-availability logic',
      timestamp: new Date().toISOString(),
    };
    results.push(r4);
    console.log(`${r4.status === 'PASS' ? '\u2713' : '\u25CB'} ${r4.id.padEnd(8)} ${r4.name.padEnd(38)} [---]     0ms`);
    console.log(`  \u2192 ${r4.notes}`);

    return results;
  },
};
