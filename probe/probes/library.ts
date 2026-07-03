import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

/** LIB-01..03 — saved-tracks endpoints; the contains-check pair discovers which path survived Feb 2026. */
export const librarySuite: ProbeSuite = {
  category: 'library',
  title: 'User Library',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.userToken;
    const trackId = ctx.cfg.probeTrackId;
    const skipNote = 'Skipped: requires Flow B (user) auth';
    const results: ProbeResult[] = [];

    results.push(
      await runProbe({
        id: 'LIB-01',
        name: 'Get saved tracks',
        method: 'GET',
        path: '/me/tracks?limit=10',
        expectation: 'pass',
        token,
        skipNote,
        inspect: (o) => {
          const b = o.body as { items?: unknown[]; total?: number };
          return {
            ok: Array.isArray(b.items),
            notes: `items array present (${b.items?.length ?? 0} returned, total: ${b.total ?? '?'})`,
          };
        },
      }),
    );

    // LIB-02 — new unified endpoint from Feb 2026 migration notes
    results.push(
      await runProbe({
        id: 'LIB-02',
        name: 'Check saved (new unified endpoint)',
        method: 'GET',
        path: `/me/library/contains?ids=${trackId}`,
        expectation: 'document',
        token,
        skipNote,
        inspect: (o) => {
          const ok = Array.isArray(o.body) && o.body.every((v) => typeof v === 'boolean');
          return { ok, notes: ok ? `boolean array returned: ${JSON.stringify(o.body)}` : 'Unexpected body shape' };
        },
      }),
    );

    // LIB-03 — old path, expected removed Feb 2026
    results.push(
      await runProbe({
        id: 'LIB-03',
        name: 'Check saved (old path, expected fail)',
        method: 'GET',
        path: `/me/tracks/contains?ids=${trackId}`,
        expectation: 'fail',
        token,
        skipNote,
        inspect: (o) => {
          const ok = Array.isArray(o.body) && o.body.every((v) => typeof v === 'boolean');
          return { ok, notes: ok ? `old path still live — boolean array: ${JSON.stringify(o.body)}` : 'Unexpected body shape' };
        },
      }),
    );

    // Cross-check: exactly one of LIB-02/LIB-03 should work. If both or
    // neither do, flag it in the notes so the report reader notices.
    const lib02 = results[1]!;
    const lib03 = results[2]!;
    const live = [lib02, lib03].filter((r) => r.status === 'PASS' || r.status === 'PASS_UNEXPECTED');
    if (lib02.status !== 'SKIP' && live.length !== 1) {
      const msg =
        live.length === 0
          ? 'NEITHER contains-check path works — library feature needs a different approach'
          : 'BOTH old and new contains-check paths work — migration not enforced yet';
      lib02.notes = `${lib02.notes} | ${msg}`;
    }

    return results;
  },
};
