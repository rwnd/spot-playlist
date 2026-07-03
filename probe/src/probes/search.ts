import { endpointProbe, getNestedArray } from './common.js';
import { makeResult, skipResult } from '../result.js';
import { spotifyFetch } from '../http.js';
import type { ProbeContext, ProbeResult } from '../types.js';

interface TrackItem {
  id?: string;
  uri?: string;
  name?: string;
  preview_url?: string | null;
  artists?: Array<{ name?: string }>;
}

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  const token = context.clientToken;
  const results: ProbeResult[] = [];

  const basic = await endpointProbe({
    id: 'SRCH-01',
    section: 'SEARCH',
    name: 'Basic track search',
    method: 'GET',
    path: '/search?q=bohemian+rhapsody&type=track&limit=10',
    token,
    successCondition: (body) => getNestedArray(body, ['tracks', 'items']).length > 0,
    notes: (body) => {
      const items = getNestedArray(body, ['tracks', 'items']) as TrackItem[];
      const first = items[0];
      if (first?.id) {
        context.shared.searchTrackId = first.id;
      }
      if (first?.uri) {
        context.shared.searchTrackUri = first.uri;
      }
      const withPreview = items.filter((item) => item.preview_url).length;
      context.shared.previewUrlCoverage = items.length > 0 ? withPreview / items.length : 0;
      return `Returned ${items.length} tracks; preview_url coverage ${withPreview}/${items.length}.`;
    },
  });
  results.push(basic);

  results.push(await probeSearchCap(context));
  results.push(await probeSearchPagination(context));
  results.push(
    await endpointProbe({
      id: 'SRCH-04',
      section: 'SEARCH',
      name: 'Search by ISRC',
      method: 'GET',
      path: `/search?q=isrc:${encodeURIComponent(context.config.probeTrackIsrc)}&type=track&limit=10`,
      token,
      successCondition: (body) => getNestedArray(body, ['tracks', 'items']).length > 0,
      notes: (body) => `Returned ${getNestedArray(body, ['tracks', 'items']).length} tracks for ISRC.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'SRCH-05',
      section: 'SEARCH',
      name: 'Artist search',
      method: 'GET',
      path: '/search?q=radiohead&type=artist&limit=10',
      token,
      successCondition: (body) => {
        const artists = getNestedArray(body, ['artists', 'items']) as Array<{ id?: string; genres?: unknown[] }>;
        const first = artists[0];
        if (first?.id) {
          context.shared.searchArtistId = first.id;
        }
        return Boolean(first?.id && Array.isArray(first.genres));
      },
      notes: (body) => `Returned ${getNestedArray(body, ['artists', 'items']).length} artists.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'SRCH-06',
      section: 'SEARCH',
      name: 'Multi-type search',
      method: 'GET',
      path: '/search?q=ok+computer&type=track,album,artist&limit=10',
      token,
      successCondition: (body) => Boolean(body?.tracks && body.albums && body.artists),
      notes: (body) => `Keys present: ${Object.keys(body ?? {}).join(', ')}`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'SRCH-07',
      section: 'SEARCH',
      name: 'Market filter IN',
      method: 'GET',
      path: '/search?q=radiohead&type=track&market=IN&limit=10',
      token,
      successCondition: (body) => getNestedArray(body, ['tracks', 'items']).length > 0,
      notes: (body) => `Returned ${getNestedArray(body, ['tracks', 'items']).length} tracks for market IN.`,
    }),
  );

  const coverage = context.shared.previewUrlCoverage;
  results.push(
    makeResult({
      id: 'SRCH-08',
      section: 'SEARCH',
      name: 'Preview URL presence',
      method: 'DERIVED',
      path: 'SRCH-01',
      status: coverage === undefined ? 'SKIP' : 'PASS',
      notes: coverage === undefined ? 'SRCH-01 did not produce track results.' : `preview_url coverage ratio=${coverage.toFixed(2)}`,
    }),
  );

  return results;
}

async function probeSearchCap(context: ProbeContext): Promise<ProbeResult> {
  if (!context.clientToken) {
    return skipResult('SRCH-02', 'SEARCH', 'Search result cap', 'GET', '/search?q=love&type=track&limit=50', 'Client token unavailable.');
  }

  const response = await spotifyFetch<Record<string, unknown>>('/search?q=love&type=track&limit=50', {
    method: 'GET',
    headers: { Authorization: `Bearer ${context.clientToken}` },
  });
  const count = getNestedArray(response.body, ['tracks', 'items']).length;
  context.shared.searchResultCap = count;

  return makeResult({
    id: 'SRCH-02',
    section: 'SEARCH',
    name: 'Search result cap',
    method: 'GET',
    path: '/search?q=love&type=track&limit=50',
    status: response.httpStatus === 200 && count <= 10 ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: response.httpStatus,
    latencyMs: response.latencyMs,
    responseShape: response.responseShape,
    errorBody: response.httpStatus === 200 ? null : response.body,
    notes: `Requested limit=50; actual items=${count}.`,
  });
}

async function probeSearchPagination(context: ProbeContext): Promise<ProbeResult> {
  if (!context.clientToken) {
    return skipResult('SRCH-03', 'SEARCH', 'Search pagination', 'GET', '/search?q=love&type=track&limit=10&offset=10', 'Client token unavailable.');
  }

  const first = await spotifyFetch<Record<string, unknown>>('/search?q=love&type=track&limit=10&offset=0', {
    method: 'GET',
    headers: { Authorization: `Bearer ${context.clientToken}` },
  });
  const second = await spotifyFetch<Record<string, unknown>>('/search?q=love&type=track&limit=10&offset=10', {
    method: 'GET',
    headers: { Authorization: `Bearer ${context.clientToken}` },
  });
  const firstIds = getNestedArray(first.body, ['tracks', 'items']).map((item) => String((item as TrackItem).id));
  const secondIds = getNestedArray(second.body, ['tracks', 'items']).map((item) => String((item as TrackItem).id));
  const different = firstIds.length > 0 && secondIds.length > 0 && firstIds.join(',') !== secondIds.join(',');

  return makeResult({
    id: 'SRCH-03',
    section: 'SEARCH',
    name: 'Search pagination',
    method: 'GET',
    path: '/search?q=love&type=track&limit=10&offset=10',
    status: first.httpStatus === 200 && second.httpStatus === 200 && different ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: second.httpStatus,
    latencyMs: first.latencyMs + second.latencyMs,
    responseShape: second.responseShape,
    errorBody: second.httpStatus === 200 ? null : second.body,
    notes: `offset=0 first id=${firstIds[0] ?? 'none'}; offset=10 first id=${secondIds[0] ?? 'none'}.`,
  });
}
