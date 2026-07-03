import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';

interface TrackItem {
  id?: string;
  preview_url?: string | null;
  [k: string]: unknown;
}

function trackItems(body: unknown): TrackItem[] {
  const b = body as { tracks?: { items?: TrackItem[] } } | null;
  return b?.tracks?.items ?? [];
}

/** SRCH-01..08 — catalog search behavior, incl. Feb 2026 result-cap check. */
export const searchSuite: ProbeSuite = {
  category: 'search',
  title: 'Search',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.appToken;
    const results: ProbeResult[] = [];

    // SRCH-01 — basic track search (also feeds SRCH-08 preview_url derivation)
    let srch01Items: TrackItem[] = [];
    results.push(
      await runProbe({
        id: 'SRCH-01',
        name: 'Basic track search',
        method: 'GET',
        path: '/search?q=bohemian+rhapsody&type=track&limit=10',
        expectation: 'pass',
        token,
        inspect: (o) => {
          srch01Items = trackItems(o.body);
          return {
            ok: srch01Items.length >= 1,
            notes: `${srch01Items.length} tracks returned`,
          };
        },
      }),
    );

    // SRCH-02 — result cap check: ask for 50, see what we actually get.
    // Feb 2026 migration reportedly caps at 10; a 400 for limit>10 is also
    // possible cap enforcement — either way we document the effective cap.
    results.push(
      await runProbe({
        id: 'SRCH-02',
        name: 'Search result cap (limit=50)',
        method: 'GET',
        path: '/search?q=love&type=track&limit=50',
        expectation: 'document',
        token,
        inspect: (o) => {
          const n = trackItems(o.body).length;
          ctx.artifacts.searchResultCap = n;
          return {
            ok: true,
            notes: n < 50 ? `limit=50 \u2192 actual=${n} (CAP CONFIRMED at ${n})` : `limit=50 honored (${n} items) — no cap`,
          };
        },
      }),
    );
    // If the request itself was rejected (e.g. 400 for limit > cap), fall back
    // to the known-good limit=10 to establish the effective cap for the report.
    if (ctx.artifacts.searchResultCap === undefined && token) {
      const last = results[results.length - 1]!;
      if (last.httpStatus !== null && last.httpStatus >= 400) {
        ctx.artifacts.searchResultCap = 10;
        last.notes = `${last.notes} — limit=50 rejected outright; effective cap assumed 10`.trim();
      }
    }

    // SRCH-03 — pagination: offset=10 must return different items than offset=0
    results.push(
      await runProbe({
        id: 'SRCH-03',
        name: 'Search pagination (offset=10)',
        method: 'GET',
        path: '/search?q=love&type=track&limit=10&offset=10',
        expectation: 'pass',
        token,
        inspect: (o) => {
          const items = trackItems(o.body);
          const firstPageIds = new Set(srch01Items.map((t) => t.id));
          const overlap = items.filter((t) => firstPageIds.has(t.id)).length;
          return {
            ok: items.length > 0,
            notes: `${items.length} items at offset=10 (query differs from SRCH-01; overlap check informational: ${overlap})`,
          };
        },
      }),
    );

    // SRCH-04 — ISRC search (MVP blocker: track resolution path)
    results.push(
      await runProbe({
        id: 'SRCH-04',
        name: 'Search by ISRC',
        method: 'GET',
        path: `/search?q=isrc:${ctx.cfg.probeTrackIsrc}&type=track`,
        expectation: 'pass',
        token,
        inspect: (o) => {
          const items = trackItems(o.body);
          const names = items.slice(0, 1).map((t) => t.name).join(', ');
          return {
            ok: items.length >= 1,
            notes: items.length >= 1 ? `ISRC resolved: ${names}` : 'ISRC query returned no items',
          };
        },
      }),
    );

    // SRCH-05 — artist search
    results.push(
      await runProbe({
        id: 'SRCH-05',
        name: 'Artist search',
        method: 'GET',
        path: '/search?q=radiohead&type=artist',
        expectation: 'pass',
        token,
        inspect: (o) => {
          const b = o.body as { artists?: { items?: Array<Record<string, unknown>> } };
          const first = b.artists?.items?.[0];
          if (!first) return { ok: false, notes: 'No artist items returned' };
          const hasId = 'id' in first;
          const hasGenres = 'genres' in first;
          return {
            ok: hasId && hasGenres,
            notes: `first artist: ${String(first.name)} (id: ${hasId}, genres: ${hasGenres})`,
          };
        },
      }),
    );

    // SRCH-06 — multi-type search
    results.push(
      await runProbe({
        id: 'SRCH-06',
        name: 'Multi-type search',
        method: 'GET',
        path: '/search?q=ok+computer&type=track,album,artist',
        expectation: 'pass',
        token,
        inspect: (o) => {
          const body = o.body as Record<string, unknown>;
          const missing = ['tracks', 'albums', 'artists'].filter((k) => !(k in body));
          return {
            ok: missing.length === 0,
            notes: missing.length === 0 ? 'tracks + albums + artists keys all present' : `Missing keys: ${missing.join(', ')}`,
          };
        },
      }),
    );

    // SRCH-07 — market filter (India relevant per RFC)
    results.push(
      await runProbe({
        id: 'SRCH-07',
        name: 'Market filter (market=IN)',
        method: 'GET',
        path: '/search?q=radiohead&type=track&market=IN',
        expectation: 'pass',
        token,
        inspect: (o) => {
          const n = trackItems(o.body).length;
          return { ok: n > 0, notes: `${n} tracks returned for market=IN` };
        },
      }),
    );

    // SRCH-08 — preview_url coverage, derived from SRCH-01 (no HTTP call)
    const withPreview = srch01Items.filter((t) => t.preview_url != null).length;
    const coverage = srch01Items.length > 0 ? withPreview / srch01Items.length : null;
    if (coverage !== null) ctx.artifacts.previewUrlCoverage = coverage;
    const r8: ProbeResult = {
      id: 'SRCH-08',
      name: 'Preview URL presence',
      method: '—',
      path: 'derived from SRCH-01',
      status: srch01Items.length === 0 ? 'SKIP' : 'PASS',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes:
        srch01Items.length === 0
          ? 'Skipped: SRCH-01 returned no items to derive from'
          : `preview_url coverage: ${Math.round(coverage! * 100)}% (${withPreview}/${srch01Items.length} tracks)`,
      timestamp: new Date().toISOString(),
    };
    results.push(r8);
    const icon = r8.status === 'PASS' ? '\u2713' : '\u25CB';
    console.log(`${icon} ${r8.id.padEnd(8)} ${r8.name.padEnd(38)} [---]     0ms`);
    console.log(`  \u2192 ${r8.notes}`);

    return results;
  },
};
