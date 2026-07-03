import type { ProbeContext, ProbeResult } from '../types.js';
import { derivedProbe, fetchProbe, skipProbe } from '../utils.js';

export async function runSearchProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.clientCredentialsToken;
  if (!token) {
    return [
      skipProbe('SRCH-01', 'Basic track search', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-02', 'Search result cap', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-03', 'Search pagination', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-04', 'Search by ISRC', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-05', 'Artist search', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-06', 'Multi-type search', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-07', 'Market filter', 'GET', '/search', 'No client credentials token'),
      skipProbe('SRCH-08', 'Preview URL presence', '—', 'derived from SRCH-01', 'No client credentials token'),
    ];
  }

  const results: ProbeResult[] = [];

  const srch01 = await fetchProbe({
    id: 'SRCH-01',
    name: 'Basic track search',
    method: 'GET',
    path: '/search?q=bohemian+rhapsody&type=track&limit=10',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: unknown[] } })?.tracks?.items ?? [];
      ctx.state.searchBasicItems = items;
      const count = items.length;
      return {
        status: httpStatus === 200 && count >= 1 ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: `${count} tracks returned`,
      };
    },
  });
  results.push(srch01);

  const srch02 = await fetchProbe({
    id: 'SRCH-02',
    name: 'Search result cap',
    method: 'GET',
    path: '/search?q=love&type=track&limit=50',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: unknown[] } })?.tracks?.items ?? [];
      const count = items.length;
      ctx.state.searchCapCount = count;
      const capped = count <= 10;
      return {
        status: httpStatus === 200 && capped ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: `limit=50 → actual=${count}${capped ? ' (CAP CONFIRMED)' : ' (CAP NOT ENFORCED)'}`,
      };
    },
  });
  results.push(srch02);

  const srch03 = await fetchProbe({
    id: 'SRCH-03',
    name: 'Search pagination',
    method: 'GET',
    path: '/search?q=love&type=track&limit=10&offset=0',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: { id?: string }[] } })?.tracks?.items ?? [];
      ctx.state.searchOffset0Ids = items.map((t) => t.id ?? '').filter(Boolean);
      return {
        status: httpStatus === 200 && items.length > 0 ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: `offset=0 returned ${items.length} items`,
      };
    },
  });
  results.push(srch03);

  const srch03b = await fetchProbe({
    id: 'SRCH-03',
    name: 'Search pagination (offset=10)',
    method: 'GET',
    path: '/search?q=love&type=track&limit=10&offset=10',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: { id?: string }[] } })?.tracks?.items ?? [];
      const offset10Ids = items.map((t) => t.id ?? '').filter(Boolean);
      const offset0Ids = ctx.state.searchOffset0Ids ?? [];
      const overlap = offset10Ids.filter((id) => offset0Ids.includes(id));
      const different = overlap.length < offset10Ids.length || offset10Ids.length === 0;
      return {
        status: httpStatus === 200 && different ? 'PASS' : 'FAIL_UNEXPECTED',
        notes:
          offset10Ids.length === 0
            ? 'offset=10 returned 0 items (end of results — pagination endpoint works)'
            : `offset=10 returned ${items.length} items, ${overlap.length} overlap with offset=0`,
      };
    },
  });
  // Replace the offset=0 entry notes with combined pagination result
  srch03.notes = `${srch03.notes}; ${srch03b.notes}`;
  if (srch03b.status === 'FAIL_UNEXPECTED') {
    srch03.status = 'FAIL_UNEXPECTED';
  }

  const srch04 = await fetchProbe({
    id: 'SRCH-04',
    name: 'Search by ISRC',
    method: 'GET',
    path: `/search?q=isrc:${ctx.config.probeTrackIsrc}&type=track`,
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: unknown[] } })?.tracks?.items ?? [];
      return {
        status: httpStatus === 200 && items.length >= 1 ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: `ISRC ${ctx.config.probeTrackIsrc} → ${items.length} result(s)`,
      };
    },
  });
  results.push(srch04);

  const srch05 = await fetchProbe({
    id: 'SRCH-05',
    name: 'Artist search',
    method: 'GET',
    path: '/search?q=radiohead&type=artist',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { artists?: { items?: { id?: string; genres?: string[] }[] } })
        ?.artists?.items ?? [];
      const first = items[0];
      const hasGenres = first?.genres !== undefined;
      return {
        status: httpStatus === 200 && first?.id && hasGenres ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: first ? `artist id=${first.id}, genres=${first.genres?.length ?? 0}` : 'No artists found',
      };
    },
  });
  results.push(srch05);

  const srch06 = await fetchProbe({
    id: 'SRCH-06',
    name: 'Multi-type search',
    method: 'GET',
    path: '/search?q=ok+computer&type=track,album,artist',
    token,
    evaluate: ({ httpStatus, body }) => {
      const b = body as { tracks?: unknown; albums?: unknown; artists?: unknown };
      const hasAll = b.tracks !== undefined && b.albums !== undefined && b.artists !== undefined;
      return {
        status: httpStatus === 200 && hasAll ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: hasAll ? 'tracks, albums, artists keys present' : 'Missing expected keys in response',
      };
    },
  });
  results.push(srch06);

  const srch07 = await fetchProbe({
    id: 'SRCH-07',
    name: 'Market filter IN',
    method: 'GET',
    path: '/search?q=radiohead&type=track&market=IN',
    token,
    evaluate: ({ httpStatus, body }) => {
      const items = (body as { tracks?: { items?: unknown[] } })?.tracks?.items ?? [];
      return {
        status: httpStatus === 200 && items.length >= 1 ? 'PASS' : 'FAIL_UNEXPECTED',
        notes: `market=IN → ${items.length} tracks`,
      };
    },
  });
  results.push(srch07);

  // SRCH-08: Preview URL presence (derived)
  const items = (ctx.state.searchBasicItems ?? []) as { preview_url?: string | null }[];
  if (items.length === 0) {
    results.push(
      derivedProbe('SRCH-08', 'Preview URL presence', 'SKIP', 'SRCH-01 returned no items', 'SRCH-01'),
    );
  } else {
    const withPreview = items.filter((t) => t.preview_url != null).length;
    const ratio = withPreview / items.length;
    results.push(
      derivedProbe(
        'SRCH-08',
        'Preview URL presence',
        'PASS',
        `preview_url coverage: ${Math.round(ratio * 100)}% (${withPreview}/${items.length} tracks have preview_url)`,
        'SRCH-01',
      ),
    );
  }

  return results;
}
