import type { ProbeContext } from '../context.js';
import { skipResult, runProbe, derivedResult } from '../probeRunner.js';
import { authHeader, httpRequest, shapeOf } from '../http.js';
import type { ProbeResult } from '../types.js';

const BASE = 'https://api.spotify.com/v1/search';

interface SpotifyTrack {
  id?: string;
  name?: string;
  preview_url?: string | null;
  external_ids?: { isrc?: string };
}

interface SearchTracksBody {
  tracks?: { items?: SpotifyTrack[] };
}

function nowIso(): string {
  return new Date().toISOString();
}

/** SRCH-01 (also feeds SRCH-08's preview_url coverage calculation). */
async function probeSrch01(
  ctx: ProbeContext,
): Promise<{ result: ProbeResult; tracks: SpotifyTrack[] | null }> {
  const id = 'SRCH-01';
  const name = 'Basic track search';
  const path = '/search?q=bohemian+rhapsody&type=track&limit=10';

  if (!ctx.clientToken) {
    return { result: skipResult(id, name, 'GET', path, 'No client credentials token available.'), tracks: null };
  }

  const url = `${BASE}?${new URLSearchParams({ q: 'bohemian rhapsody', type: 'track', limit: '10' })}`;
  const http = await httpRequest(url, { headers: authHeader(ctx.clientToken) });
  const body = http.body as SearchTracksBody | null;
  const items = body?.tracks?.items ?? [];
  const passed = http.ok && items.length >= 1;

  return {
    result: {
      id,
      name,
      method: 'GET',
      path,
      status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes: passed ? `Returned ${items.length} tracks` : `Expected >=1 track, got ${items.length} (HTTP ${http.httpStatus})`,
      timestamp: nowIso(),
    },
    tracks: http.ok ? items : null,
  };
}

/** SRCH-08 — derived from SRCH-01's result set, no extra HTTP call. */
function probeSrch08(tracks: SpotifyTrack[] | null, ctx: ProbeContext): ProbeResult {
  if (!tracks || tracks.length === 0) {
    ctx.metrics.previewUrlCoverage = null;
    return derivedResult({
      id: 'SRCH-08',
      name: 'Preview URL presence',
      path: 'derived from SRCH-01',
      status: 'SKIP',
      notes: 'SRCH-01 returned no tracks to inspect.',
    });
  }

  const withPreview = tracks.filter((t) => Boolean(t.preview_url)).length;
  const ratio = withPreview / tracks.length;
  ctx.metrics.previewUrlCoverage = ratio;

  return derivedResult({
    id: 'SRCH-08',
    name: 'Preview URL presence',
    path: 'derived from SRCH-01',
    status: 'PASS',
    notes: `preview_url coverage: ${(ratio * 100).toFixed(0)}% (${withPreview}/${tracks.length} tracks)`,
  });
}

/** SRCH-02 — also records the observed cap into ctx.metrics for the capability report. */
async function probeSrch02(ctx: ProbeContext): Promise<ProbeResult> {
  const id = 'SRCH-02';
  const name = 'Search result cap';
  const path = '/search?q=love&type=track&limit=50';

  if (!ctx.clientToken) {
    return skipResult(id, name, 'GET', path, 'No client credentials token available.');
  }

  const url = `${BASE}?${new URLSearchParams({ q: 'love', type: 'track', limit: '50' })}`;
  const http = await httpRequest(url, { headers: authHeader(ctx.clientToken) });
  const body = http.body as SearchTracksBody | null;
  const itemCount = body?.tracks?.items?.length ?? 0;

  if (http.ok) ctx.metrics.searchResultCap = itemCount;

  const cappedAtTen = itemCount <= 10;
  // We predict the Feb 2026 cap (<=10) is in effect; PASS_UNEXPECTED if Spotify actually still honors limit=50.
  const status = http.ok ? (cappedAtTen ? 'PASS' : 'PASS_UNEXPECTED') : 'FAIL_UNEXPECTED';

  return {
    id,
    name,
    method: 'GET',
    path,
    status,
    httpStatus: http.httpStatus,
    latencyMs: http.latencyMs,
    responseShape: shapeOf(http.body),
    errorBody: http.ok ? null : http.body,
    notes: http.ok
      ? `limit=50 -> actual=${itemCount}${cappedAtTen ? ' (10-result cap confirmed)' : ' (cap NOT enforced — limit=50 was honored)'}`
      : `Expected 200, got ${http.httpStatus}`,
    timestamp: nowIso(),
  };
}

/** SRCH-03 — needs two requests to compare item sets across offsets. */
async function probeSrch03(ctx: ProbeContext): Promise<ProbeResult> {
  const id = 'SRCH-03';
  const name = 'Search pagination';
  const path = '/search?q=love&type=track&limit=10&offset=10 (vs offset=0)';

  if (!ctx.clientToken) {
    return skipResult(id, name, 'GET', path, 'No client credentials token available.');
  }

  const urlOffset0 = `${BASE}?${new URLSearchParams({ q: 'love', type: 'track', limit: '10', offset: '0' })}`;
  const urlOffset10 = `${BASE}?${new URLSearchParams({ q: 'love', type: 'track', limit: '10', offset: '10' })}`;

  const httpA = await httpRequest(urlOffset0, { headers: authHeader(ctx.clientToken) });
  const httpB = await httpRequest(urlOffset10, { headers: authHeader(ctx.clientToken) });

  const idsA = new Set(((httpA.body as SearchTracksBody | null)?.tracks?.items ?? []).map((t) => t.id));
  const itemsB = (httpB.body as SearchTracksBody | null)?.tracks?.items ?? [];
  const overlap = itemsB.filter((t) => t.id && idsA.has(t.id)).length;
  const passed = httpA.ok && httpB.ok && itemsB.length > 0 && overlap === 0;

  return {
    id,
    name,
    method: 'GET',
    path,
    status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: httpB.httpStatus,
    latencyMs: httpA.latencyMs + httpB.latencyMs,
    responseShape: shapeOf(httpB.body),
    errorBody: httpA.ok && httpB.ok ? null : (httpB.body ?? httpA.body),
    notes: passed
      ? `offset=10 returned ${itemsB.length} distinct items (0 overlap with offset=0)`
      : `offset=0 status ${httpA.httpStatus}, offset=10 status ${httpB.httpStatus}, overlap=${overlap}`,
    timestamp: nowIso(),
  };
}

async function probeSrch04(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `${BASE}?${new URLSearchParams({ q: `isrc:${ctx.config.probeTrackIsrc}`, type: 'track' })}`;
  return runProbe({
    id: 'SRCH-04',
    name: 'Search by ISRC',
    method: 'GET',
    path: `/search?q=isrc:${ctx.config.probeTrackIsrc}&type=track`,
    url,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as SearchTracksBody | null)?.tracks?.items ?? [];
      const matched = items.find((t) => t.external_ids?.isrc === ctx.config.probeTrackIsrc);
      return {
        passed: http.ok && items.length >= 1,
        notes: matched
          ? `Found matching track "${matched.name}" via ISRC`
          : `Returned ${items.length} item(s), none confirmed matching the ISRC field`,
      };
    },
  });
}

async function probeSrch05(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `${BASE}?${new URLSearchParams({ q: 'radiohead', type: 'artist' })}`;
  return runProbe({
    id: 'SRCH-05',
    name: 'Artist search',
    method: 'GET',
    path: '/search?q=radiohead&type=artist',
    url,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as { artists?: { items?: Array<{ id?: string; genres?: unknown }> } } | null)?.artists
        ?.items ?? [];
      const first = items[0];
      const passed = http.ok && Boolean(first?.id) && Array.isArray(first?.genres);
      return { passed, notes: passed ? `artist id/genres present (${items.length} results)` : `Missing id/genres on artist result` };
    },
  });
}

async function probeSrch06(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `${BASE}?${new URLSearchParams({ q: 'ok computer', type: 'track,album,artist' })}`;
  return runProbe({
    id: 'SRCH-06',
    name: 'Multi-type search',
    method: 'GET',
    path: '/search?q=ok+computer&type=track,album,artist',
    url,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const body = http.body as Record<string, unknown> | null;
      const keys = ['tracks', 'albums', 'artists'];
      const hasAll = http.ok && !!body && keys.every((k) => k in body);
      return { passed: hasAll, notes: hasAll ? 'tracks/albums/artists all present' : `Missing one of tracks/albums/artists keys` };
    },
  });
}

async function probeSrch07(ctx: ProbeContext): Promise<ProbeResult> {
  const url = `${BASE}?${new URLSearchParams({ q: 'radiohead', type: 'track', market: 'IN' })}`;
  return runProbe({
    id: 'SRCH-07',
    name: 'Market filter (IN)',
    method: 'GET',
    path: '/search?q=radiohead&type=track&market=IN',
    url,
    token: ctx.clientToken,
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as SearchTracksBody | null)?.tracks?.items ?? [];
      return { passed: http.ok && items.length >= 1, notes: `Returned ${items.length} tracks for market=IN` };
    },
  });
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];

  const { result: r1, tracks } = await probeSrch01(ctx);
  results.push(r1);

  const r2 = await probeSrch02(ctx);
  results.push(r2);

  const r3 = await probeSrch03(ctx);
  results.push(r3);

  const r4 = await probeSrch04(ctx);
  results.push(r4);

  const r5 = await probeSrch05(ctx);
  results.push(r5);

  const r6 = await probeSrch06(ctx);
  results.push(r6);

  const r7 = await probeSrch07(ctx);
  results.push(r7);

  const r8 = probeSrch08(tracks, ctx);
  results.push(r8);

  return results;
}
