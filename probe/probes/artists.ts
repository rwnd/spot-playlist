import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

/** ART-01..04 — artist metadata; top-tracks and related-artists expected dead. */
export const artistsSuite: ProbeSuite = {
  category: 'artists',
  title: 'Artists',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.appToken;
    const id = ctx.cfg.probeArtistId;
    const results: ProbeResult[] = [];

    results.push(
      await runProbe({
        id: 'ART-01',
        name: 'Get artist',
        method: 'GET',
        path: `/artists/${id}`,
        expectation: 'pass',
        token,
        inspect: (o) => {
          const body = o.body as Record<string, unknown>;
          const missing = ['genres', 'popularity'].filter((k) => !(k in body));
          return {
            ok: missing.length === 0,
            notes:
              missing.length === 0
                ? `${String(body.name)} — popularity ${String(body.popularity)}, genres: [${(body.genres as string[]).join(', ')}]`
                : `Missing expected fields: ${missing.join(', ')}`,
          };
        },
      }),
    );

    // ART-02 — removed Feb 2026 per migration notes, expect 404
    results.push(
      await runProbe({
        id: 'ART-02',
        name: 'Artist top tracks (expected fail)',
        method: 'GET',
        path: `/artists/${id}/top-tracks?market=US`,
        expectation: 'fail',
        token,
      }),
    );

    // ART-03 — removed Nov 2024, expect 403/404
    results.push(
      await runProbe({
        id: 'ART-03',
        name: 'Related artists (expected fail)',
        method: 'GET',
        path: `/artists/${id}/related-artists`,
        expectation: 'fail',
        token,
      }),
    );

    // ART-04 — alternative discovery path if top-tracks is gone
    results.push(
      await runProbe({
        id: 'ART-04',
        name: 'Artist albums',
        method: 'GET',
        path: `/artists/${id}/albums?limit=10`,
        expectation: 'pass',
        token,
        inspect: (o) => {
          const b = o.body as { items?: unknown[] };
          const n = b.items?.length ?? 0;
          return { ok: n > 0, notes: `${n} albums returned` };
        },
      }),
    );

    return results;
  },
};
