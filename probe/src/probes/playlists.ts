import { persistEnvValue } from '../config.js';
import { skipReasonForMissingUserToken, type ProbeContext } from '../context.js';
import { authHeader, httpRequest, shapeOf, type HttpResult } from '../http.js';
import { describeError, runProbe, skipResult } from '../probeRunner.js';
import type { ProbeResult } from '../types.js';

const TEST_PLAYLIST_NAME = '[VibeQueue Probe \u2014 DO NOT DELETE]';
const TEST_PLAYLIST_DESCRIPTION =
  'Scratch playlist used by the RFC-001 API probe (probe/src/probes/playlists.ts). Safe to leave empty between runs.';

function nowIso(): string {
  return new Date().toISOString();
}

function trackUri(id: string): string {
  return `spotify:track:${id}`;
}

/**
 * PL-02 — resolves (or creates) the dedicated scratch playlist used by every
 * other playlist probe in this run. Returns the resolved playlist id even on
 * failure paths so downstream probes can decide to SKIP cleanly.
 */
async function ensureTestPlaylist(ctx: ProbeContext): Promise<{ result: ProbeResult; playlistId: string | null }> {
  const id = 'PL-02';
  const name = 'Create playlist (new endpoint, own user)';
  const path = 'POST /me/playlists';

  if (!ctx.userToken) {
    return { result: skipResult(id, name, 'POST', path, skipReasonForMissingUserToken()), playlistId: null };
  }

  if (ctx.config.testPlaylistId) {
    const checkUrl = `https://api.spotify.com/v1/playlists/${ctx.config.testPlaylistId}`;
    const check = await httpRequest(checkUrl, { headers: authHeader(ctx.userToken) });
    if (check.ok) {
      return {
        result: {
          id,
          name,
          method: 'POST',
          path,
          status: 'PASS',
          httpStatus: check.httpStatus,
          latencyMs: check.latencyMs,
          responseShape: shapeOf(check.body),
          errorBody: null,
          notes: `Reused existing TEST_PLAYLIST_ID=${ctx.config.testPlaylistId}`,
          timestamp: nowIso(),
        },
        playlistId: ctx.config.testPlaylistId,
      };
    }
    // Stored id is stale (deleted/inaccessible) — fall through and create a fresh one.
  }

  const http = await httpRequest('https://api.spotify.com/v1/me/playlists', {
    method: 'POST',
    headers: { ...authHeader(ctx.userToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: TEST_PLAYLIST_NAME, description: TEST_PLAYLIST_DESCRIPTION, public: false }),
  });
  const body = http.body as { id?: string } | null;
  const passed = http.ok && Boolean(body?.id);

  if (passed && body?.id) {
    persistEnvValue('TEST_PLAYLIST_ID', body.id);
  }

  return {
    result: {
      id,
      name,
      method: 'POST',
      path,
      status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes: passed
        ? `Created new test playlist, id=${body?.id} (saved to .env.probe)`
        : `Expected 200/201 + playlist id, got HTTP ${http.httpStatus} — ${describeError(http)}`,
      timestamp: nowIso(),
    },
    playlistId: passed ? (body?.id ?? null) : null,
  };
}

async function probePl01(ctx: ProbeContext): Promise<ProbeResult> {
  return runProbe({
    id: 'PL-01',
    name: "Get current user's playlists",
    method: 'GET',
    path: '/me/playlists?limit=10',
    url: 'https://api.spotify.com/v1/me/playlists?limit=10',
    token: ctx.userToken,
    tokenMissingReason: skipReasonForMissingUserToken(),
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as { items?: unknown[] } | null)?.items;
      return { passed: http.ok && Array.isArray(items), notes: `Returned ${items?.length ?? 0} playlists` };
    },
  });
}

async function probePl03(ctx: ProbeContext, playlistId: string | null): Promise<ProbeResult> {
  if (!playlistId) return skipResult('PL-03', 'Get playlist details', 'GET', '/playlists/{id}', 'No test playlist id (PL-02 failed).');
  return runProbe({
    id: 'PL-03',
    name: 'Get playlist details',
    method: 'GET',
    path: `/playlists/${playlistId}`,
    url: `https://api.spotify.com/v1/playlists/${playlistId}`,
    token: ctx.userToken,
    expected: 'pass',
    evaluate: (http) => {
      const body = http.body as { id?: string } | null;
      return { passed: http.ok && body?.id === playlistId, notes: http.ok ? 'Playlist object returned' : `HTTP ${http.httpStatus}` };
    },
  });
}

async function probePl04(ctx: ProbeContext, playlistId: string | null): Promise<ProbeResult> {
  if (!playlistId) return skipResult('PL-04', 'Get playlist items (new path)', 'GET', '/playlists/{id}/items', 'No test playlist id.');
  return runProbe({
    id: 'PL-04',
    name: 'Get playlist items (new path)',
    method: 'GET',
    path: `/playlists/${playlistId}/items`,
    url: `https://api.spotify.com/v1/playlists/${playlistId}/items`,
    token: ctx.userToken,
    expected: 'pass',
    evaluate: (http) => {
      const items = (http.body as { items?: unknown[] } | null)?.items;
      return { passed: http.ok && Array.isArray(items), notes: `Returned ${items?.length ?? 0} items` };
    },
  });
}

async function probePl05(ctx: ProbeContext, playlistId: string | null): Promise<ProbeResult> {
  if (!playlistId)
    return skipResult('PL-05', 'Get playlist tracks (old path, expect FAIL)', 'GET', '/playlists/{id}/tracks', 'No test playlist id.');
  return runProbe({
    id: 'PL-05',
    name: 'Get playlist tracks (old path, expect FAIL)',
    method: 'GET',
    path: `/playlists/${playlistId}/tracks`,
    url: `https://api.spotify.com/v1/playlists/${playlistId}/tracks`,
    token: ctx.userToken,
    expected: 'fail',
    evaluate: (http) => ({
      passed: http.ok,
      notes: http.ok ? 'Old /tracks path still live' : `Confirmed dead/renamed: HTTP ${http.httpStatus} — ${describeError(http)}`,
    }),
  });
}

async function addItems(
  ctx: ProbeContext,
  playlistId: string,
  path: string,
  uris: string[],
): Promise<HttpResult> {
  return httpRequest(`https://api.spotify.com/v1/playlists/${playlistId}${path}`, {
    method: 'POST',
    headers: { ...authHeader(ctx.userToken as string), 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris }),
  });
}

async function probePl06(
  ctx: ProbeContext,
  playlistId: string | null,
  uris: string[],
): Promise<{ result: ProbeResult; added: boolean }> {
  const id = 'PL-06';
  const name = 'Add items to playlist (new path)';
  const path = `/playlists/${playlistId ?? '{id}'}/items`;

  if (!playlistId) return { result: skipResult(id, name, 'POST', path, 'No test playlist id.'), added: false };
  if (!ctx.userToken) return { result: skipResult(id, name, 'POST', path, skipReasonForMissingUserToken()), added: false };

  const http = await addItems(ctx, playlistId, '/items', uris);
  const body = http.body as { snapshot_id?: string } | null;
  const passed = http.ok && Boolean(body?.snapshot_id);

  return {
    result: {
      id,
      name,
      method: 'POST',
      path,
      status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes: passed ? `Added ${uris.length} tracks, snapshot_id=${body?.snapshot_id}` : `Expected 201 + snapshot_id, got HTTP ${http.httpStatus} — ${describeError(http)}`,
      timestamp: nowIso(),
    },
    added: passed,
  };
}

async function probePl07(
  ctx: ProbeContext,
  playlistId: string | null,
  uris: string[],
): Promise<{ result: ProbeResult; added: boolean }> {
  const id = 'PL-07';
  const name = 'Add items (old path, expect FAIL)';
  const path = `/playlists/${playlistId ?? '{id}'}/tracks`;

  if (!playlistId) return { result: skipResult(id, name, 'POST', path, 'No test playlist id.'), added: false };
  if (!ctx.userToken) return { result: skipResult(id, name, 'POST', path, skipReasonForMissingUserToken()), added: false };

  const http = await addItems(ctx, playlistId, '/tracks', uris);
  const passed = http.ok;

  return {
    result: {
      id,
      name,
      method: 'POST',
      path,
      status: passed ? 'PASS_UNEXPECTED' : 'FAIL_EXPECTED',
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes: passed
        ? 'Old /tracks write path still live — unexpectedly added items'
        : `Confirmed dead/renamed: HTTP ${http.httpStatus} — ${describeError(http)}`,
      timestamp: nowIso(),
    },
    added: passed,
  };
}

async function probePl09(ctx: ProbeContext, playlistId: string | null, itemsAdded: number): Promise<ProbeResult> {
  const id = 'PL-09';
  const name = 'Update playlist items order';
  const path = `/playlists/${playlistId ?? '{id}'}/items`;

  if (!playlistId) return skipResult(id, name, 'PUT', path, 'No test playlist id.');
  if (!ctx.userToken) return skipResult(id, name, 'PUT', path, skipReasonForMissingUserToken());
  if (itemsAdded < 2) return skipResult(id, name, 'PUT', path, 'Fewer than 2 items in the playlist — reorder is not meaningful.');

  const http = await httpRequest(`https://api.spotify.com/v1/playlists/${playlistId}/items`, {
    method: 'PUT',
    headers: { ...authHeader(ctx.userToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ range_start: 0, insert_before: 2, range_length: 1 }),
  });
  const body = http.body as { snapshot_id?: string } | null;
  const passed = http.ok && Boolean(body?.snapshot_id);

  return {
    id,
    name,
    method: 'PUT',
    path,
    status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: http.httpStatus,
    latencyMs: http.latencyMs,
    responseShape: shapeOf(http.body),
    errorBody: http.ok ? null : http.body,
    notes: passed ? `Reordered, snapshot_id=${body?.snapshot_id}` : `Expected 200 + snapshot_id, got HTTP ${http.httpStatus} — ${describeError(http)}`,
    timestamp: nowIso(),
  };
}

async function probePl10(ctx: ProbeContext, playlistId: string | null): Promise<ProbeResult> {
  if (!playlistId)
    return skipResult('PL-10', 'Playlist items pagination', 'GET', '/playlists/{id}/items?limit=10&offset=0', 'No test playlist id.');
  return runProbe({
    id: 'PL-10',
    name: 'Playlist items pagination',
    method: 'GET',
    path: `/playlists/${playlistId}/items?limit=10&offset=0`,
    url: `https://api.spotify.com/v1/playlists/${playlistId}/items?limit=10&offset=0`,
    token: ctx.userToken,
    expected: 'pass',
    evaluate: (http) => {
      const body = http.body as { items?: unknown[]; total?: number; limit?: number; offset?: number } | null;
      const passed = http.ok && Array.isArray(body?.items) && typeof body?.total === 'number';
      return {
        passed,
        notes: passed
          ? `total=${body?.total}, limit=${body?.limit}, offset=${body?.offset} (test playlist too small to fully exercise pagination — structure verified)`
          : `Expected paginated items response, got HTTP ${http.httpStatus}`,
      };
    },
  });
}

async function probePl11(ctx: ProbeContext): Promise<ProbeResult> {
  const publicId = ctx.config.probePublicPlaylistId;
  return runProbe({
    id: 'PL-11',
    name: 'Playlist items for non-owned playlist',
    method: 'GET',
    path: `/playlists/${publicId}/items`,
    url: `https://api.spotify.com/v1/playlists/${publicId}/items`,
    token: ctx.userToken,
    tokenMissingReason: skipReasonForMissingUserToken(),
    // No hard prediction here — RFC flags this as "document exact response shape", not a strict pass/fail gate.
    expected: 'pass',
    evaluate: (http) => {
      if (!http.ok) return { passed: false, notes: `HTTP ${http.httpStatus} — ${describeError(http)}` };
      const body = http.body as Record<string, unknown> | null;
      const hasItems = Boolean(body && 'items' in body);
      return {
        passed: true,
        notes: hasItems
          ? `items field present (contrary to RFC prediction of metadata-only response) — ${JSON.stringify(shapeOf(body))}`
          : `items field absent as RFC predicted — response keys: ${JSON.stringify(shapeOf(body))}`,
      };
    },
  });
}

async function probePl08(ctx: ProbeContext, playlistId: string | null, urisToRemove: string[]): Promise<ProbeResult> {
  const id = 'PL-08';
  const name = 'Remove playlist items (cleanup)';
  const path = `/playlists/${playlistId ?? '{id}'}/items`;

  if (!playlistId) return skipResult(id, name, 'DELETE', path, 'No test playlist id.');
  if (!ctx.userToken) return skipResult(id, name, 'DELETE', path, skipReasonForMissingUserToken());
  if (urisToRemove.length === 0) return skipResult(id, name, 'DELETE', path, 'Nothing was added this run — nothing to clean up.');

  const http = await httpRequest(`https://api.spotify.com/v1/playlists/${playlistId}/items`, {
    method: 'DELETE',
    headers: { ...authHeader(ctx.userToken), 'Content-Type': 'application/json' },
    body: JSON.stringify({ tracks: urisToRemove.map((uri) => ({ uri })) }),
  });
  const passed = http.ok;

  return {
    id,
    name,
    method: 'DELETE',
    path,
    status: passed ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: http.httpStatus,
    latencyMs: http.latencyMs,
    responseShape: shapeOf(http.body),
    errorBody: http.ok ? null : http.body,
    notes: passed
      ? `Removed ${urisToRemove.length} uri(s) added during this run — test playlist is clean`
      : `Cleanup FAILED — test playlist may still contain probe tracks. HTTP ${http.httpStatus} — ${describeError(http)}`,
    timestamp: nowIso(),
  };
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];

  const r01 = await probePl01(ctx);
  results.push(r01);

  const { result: r02, playlistId } = await ensureTestPlaylist(ctx);
  results.push(r02);

  results.push(await probePl03(ctx, playlistId));
  results.push(await probePl04(ctx, playlistId));
  results.push(await probePl05(ctx, playlistId));

  const uris = [trackUri(ctx.config.probeTrackId), trackUri(ctx.config.probeTrackId2)];
  const addedUris: string[] = [];

  const { result: r06, added: added06 } = await probePl06(ctx, playlistId, uris);
  results.push(r06);
  if (added06) addedUris.push(...uris);

  const { result: r07, added: added07 } = await probePl07(ctx, playlistId, uris);
  results.push(r07);
  if (added07) addedUris.push(...uris);

  // Executed in this order (not RFC table order) so reorder/pagination run
  // while items exist, and cleanup (PL-08) always runs last — see RFC 6.5.
  results.push(await probePl09(ctx, playlistId, added06 ? uris.length : 0));
  results.push(await probePl10(ctx, playlistId));
  results.push(await probePl11(ctx));
  results.push(await probePl08(ctx, playlistId, addedUris));

  return results;
}
