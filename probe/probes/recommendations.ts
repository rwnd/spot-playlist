import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

/**
 * REC-01 — /recommendations was removed for new apps Nov 2024. We expect 403.
 * The exact error body matters: it tells product code what "endpoint gone for
 * this app" looks like vs a plain 404.
 */
export const recommendationsSuite: ProbeSuite = {
  category: 'recommendations',
  title: 'Recommendations',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    return [
      await runProbe({
        id: 'REC-01',
        name: 'Recommendations (expected fail)',
        method: 'GET',
        path: `/recommendations?seed_tracks=${ctx.cfg.probeTrackId}&limit=5`,
        expectation: 'fail',
        token: ctx.appToken,
      }),
    ];
  },
};
