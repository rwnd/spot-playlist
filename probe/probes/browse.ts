import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

/** BRW-01..02 — browse endpoints expected dead (Feb 2026 / Nov 2024). */
export const browseSuite: ProbeSuite = {
  category: 'browse',
  title: 'Browse',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.appToken;
    return [
      await runProbe({
        id: 'BRW-01',
        name: 'New releases (expected fail)',
        method: 'GET',
        path: '/browse/new-releases',
        expectation: 'fail',
        token,
      }),
      await runProbe({
        id: 'BRW-02',
        name: 'Featured playlists (expected fail)',
        method: 'GET',
        path: '/browse/featured-playlists',
        expectation: 'fail',
        token,
      }),
    ];
  },
};
