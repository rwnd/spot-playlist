import { writeTestPlaylistId } from '../auth.js';
import type { ProbeContext, ProbeResult } from '../types.js';
import { SPOTIFY_API_BASE } from '../types.js';
import { fetchProbe, skipProbe } from '../utils.js';

/** Second stable track for multi-add tests (Don't Stop Me Now) */
const PROBE_TRACK_ID_2 = '5T8EDUDqKcs6YOYOTZzrUp';

async function ensureTestPlaylist(ctx: ProbeContext): Promise<string | null> {
  if (ctx.testPlaylistId) return ctx.testPlaylistId;
  if (!ctx.userToken) return null;

  const res = await fetch(`${SPOTIFY_API_BASE}/me/playlists`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ctx.userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: '[VibeQueue Probe — DO NOT DELETE]',
      description: 'Auto-created by RFC-001 probe script. Safe to delete manually.',
      public: false,
    }),
  });

  const body = (await res.json().catch(() => null)) as { id?: string } | null;
  if (res.ok && body?.id) {
    ctx.testPlaylistId = body.id;
    writeTestPlaylistId(body.id);
    return body.id;
  }
  return null;
}

export async function runPlaylistProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const token = ctx.userToken;
  if (!token) {
    return [
      skipProbe('PL-01', "Get current user's playlists", 'GET', '/me/playlists', 'No user token — PKCE auth required'),
      skipProbe('PL-02', 'Create playlist', 'POST', '/me/playlists', 'No user token'),
      skipProbe('PL-03', 'Get playlist details', 'GET', '/playlists/{id}', 'No user token'),
      skipProbe('PL-04', 'Get playlist items (new path)', 'GET', '/playlists/{id}/items', 'No user token'),
      skipProbe('PL-05', 'Get playlist tracks (old path)', 'GET', '/playlists/{id}/tracks', 'No user token'),
      skipProbe('PL-06', 'Add items to playlist (new path)', 'POST', '/playlists/{id}/items', 'No user token'),
      skipProbe('PL-07', 'Add items (old path)', 'POST', '/playlists/{id}/tracks', 'No user token'),
      skipProbe('PL-08', 'Remove playlist items', 'DELETE', '/playlists/{id}/items', 'No user token'),
      skipProbe('PL-09', 'Update playlist items order', 'PUT', '/playlists/{id}/items', 'No user token'),
      skipProbe('PL-10', 'Playlist items pagination', 'GET', '/playlists/{id}/items', 'No user token'),
      skipProbe('PL-11', 'Playlist items for non-owned playlist', 'GET', '/playlists/{id}/items', 'No user token'),
    ];
  }

  const results: ProbeResult[] = [];
  ctx.testPlaylistId = ctx.config.testPlaylistId ?? ctx.testPlaylistId;

  results.push(
    await fetchProbe({
      id: 'PL-01',
      name: "Get current user's playlists",
      method: 'GET',
      path: '/me/playlists?limit=10',
      token,
      evaluate: ({ httpStatus, body }) => {
        const items = (body as { items?: unknown[] })?.items;
        const ok = httpStatus === 200 && Array.isArray(items);
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `${items.length} playlists` : 'Expected items array',
        };
      },
    }),
  );

  // PL-02: Create or reuse test playlist
  const pl02Start = Date.now();
  let playlistId = ctx.testPlaylistId;

  if (!playlistId) {
    playlistId = await ensureTestPlaylist(ctx);
  }

  if (playlistId) {
    results.push({
      id: 'PL-02',
      name: 'Create playlist (or reuse existing)',
      method: 'POST',
      path: '/me/playlists',
      status: 'PASS',
      httpStatus: ctx.config.testPlaylistId ? 200 : 201,
      latencyMs: Date.now() - pl02Start,
      responseShape: { id: 'string', name: 'string' },
      errorBody: null,
      notes: ctx.config.testPlaylistId
        ? `Reusing TEST_PLAYLIST_ID=${playlistId}`
        : `Created test playlist id=${playlistId}, saved to .env.probe`,
      timestamp: new Date().toISOString(),
    });
  } else {
    results.push({
      id: 'PL-02',
      name: 'Create playlist',
      method: 'POST',
      path: '/me/playlists',
      status: 'FAIL_UNEXPECTED',
      httpStatus: null,
      latencyMs: Date.now() - pl02Start,
      responseShape: null,
      errorBody: null,
      notes: 'Failed to create or resolve test playlist',
      timestamp: new Date().toISOString(),
    });
    // Can't continue playlist write probes without a playlist
    const remaining = ['PL-03', 'PL-04', 'PL-05', 'PL-06', 'PL-07', 'PL-08', 'PL-09', 'PL-10'];
    for (const id of remaining) {
      results.push(skipProbe(id, id, '—', `/playlists/{id}`, 'No test playlist available'));
    }
    results.push(
      await fetchProbe({
        id: 'PL-11',
        name: 'Playlist items for non-owned playlist',
        method: 'GET',
        path: `/playlists/${ctx.config.probePublicPlaylistId}`,
        token,
        evaluate: ({ httpStatus, body, responseShape }) => {
          const b = body as { items?: unknown };
          const itemsAbsent = b.items === undefined;
          return {
            status: httpStatus === 200 ? 'PASS' : 'FAIL_UNEXPECTED',
            notes: `public playlist response keys: ${responseShape ? Object.keys(responseShape).join(', ') : 'none'}; items field ${itemsAbsent ? 'absent' : 'present'}`,
          };
        },
      }),
    );
    return results;
  }

  results.push(
    await fetchProbe({
      id: 'PL-03',
      name: 'Get playlist details',
      method: 'GET',
      path: `/playlists/${playlistId}`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const ok = httpStatus === 200 && !!(body as { id?: string })?.id;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `playlist id=${(body as { id: string }).id}` : 'Missing playlist object',
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'PL-04',
      name: 'Get playlist items (new path)',
      method: 'GET',
      path: `/playlists/${playlistId}/items`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const items = (body as { items?: unknown[] })?.items;
        const ok = httpStatus === 200 && Array.isArray(items);
        ctx.state.playlistItemCount = items?.length ?? 0;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `${items.length} items in playlist` : 'Expected items array',
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'PL-05',
      name: 'Get playlist tracks (old path, expect fail)',
      method: 'GET',
      path: `/playlists/${playlistId}/tracks`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const failed = httpStatus === 404 || httpStatus === 410 || !((body as { items?: unknown })?.items);
        return {
          status: failed ? 'FAIL_EXPECTED' : 'PASS_UNEXPECTED',
          notes: `Old /tracks path returned HTTP ${httpStatus}`,
        };
      },
    }),
  );

  const trackUris = [
    `spotify:track:${ctx.config.probeTrackId}`,
    `spotify:track:${PROBE_TRACK_ID_2}`,
  ];
  ctx.state.addedTrackUris = trackUris;

  results.push(
    await fetchProbe({
      id: 'PL-06',
      name: 'Add items to playlist (new path)',
      method: 'POST',
      path: `/playlists/${playlistId}/items`,
      token,
      body: { uris: trackUris },
      evaluate: ({ httpStatus, body }) => {
        const snapshot = (body as { snapshot_id?: string })?.snapshot_id;
        const ok = (httpStatus === 201 || httpStatus === 200) && !!snapshot;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `Added ${trackUris.length} tracks, snapshot_id=${snapshot}` : `HTTP ${httpStatus}`,
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'PL-07',
      name: 'Add items (old path, expect fail)',
      method: 'POST',
      path: `/playlists/${playlistId}/tracks`,
      token,
      body: { uris: trackUris },
      evaluate: ({ httpStatus }) => ({
        status: httpStatus === 404 || httpStatus === 410 ? 'FAIL_EXPECTED' : 'PASS_UNEXPECTED',
        notes: `Old POST /tracks returned HTTP ${httpStatus}`,
      }),
    }),
  );

  // PL-09: Reorder items (swap positions if we have 2+ items)
  results.push(
    await fetchProbe({
      id: 'PL-09',
      name: 'Update playlist items order',
      method: 'PUT',
      path: `/playlists/${playlistId}/items`,
      token,
      body: {
        range_start: 1,
        insert_before: 0,
        range_length: 1,
      },
      evaluate: ({ httpStatus, body }) => {
        const snapshot = (body as { snapshot_id?: string })?.snapshot_id;
        const ok = httpStatus === 200 && !!snapshot;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `Reordered items, snapshot_id=${snapshot}` : `HTTP ${httpStatus}`,
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'PL-10',
      name: 'Playlist items pagination',
      method: 'GET',
      path: `/playlists/${playlistId}/items?limit=10&offset=0`,
      token,
      evaluate: ({ httpStatus, body }) => {
        const b = body as { items?: unknown[]; total?: number; limit?: number; offset?: number };
        const ok = httpStatus === 200 && Array.isArray(b.items);
        const total = b.total ?? b.items?.length ?? 0;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok
            ? `limit=${b.limit ?? 10}, offset=${b.offset ?? 0}, total=${total}${total > 10 ? ' (pagination applicable)' : ' (playlist ≤10 items)'}`
            : 'Pagination request failed',
        };
      },
    }),
  );

  // PL-08: Cleanup — remove added tracks (run after other write tests)
  results.push(
    await fetchProbe({
      id: 'PL-08',
      name: 'Remove playlist items',
      method: 'DELETE',
      path: `/playlists/${playlistId}/items`,
      token,
      body: { tracks: trackUris.map((uri) => ({ uri })) },
      evaluate: ({ httpStatus, body }) => {
        const snapshot = (body as { snapshot_id?: string })?.snapshot_id;
        const ok = httpStatus === 200 && !!snapshot;
        return {
          status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: ok ? `Removed ${trackUris.length} tracks, snapshot_id=${snapshot}` : `HTTP ${httpStatus}`,
        };
      },
    }),
  );

  results.push(
    await fetchProbe({
      id: 'PL-11',
      name: 'Playlist items for non-owned playlist',
      method: 'GET',
      path: `/playlists/${ctx.config.probePublicPlaylistId}`,
      token,
      evaluate: ({ httpStatus, body, responseShape }) => {
        const b = body as { items?: unknown; tracks?: unknown };
        const itemsAbsent = b.items === undefined && b.tracks === undefined;
        return {
          status: httpStatus === 200 ? 'PASS' : 'FAIL_UNEXPECTED',
          notes: `Spotify-owned playlist (${ctx.config.probePublicPlaylistId}): keys=[${responseShape ? Object.keys(responseShape).join(', ') : ''}]; track items ${itemsAbsent ? 'absent from response (metadata only)' : 'present'}`,
        };
      },
    }),
  );

  return results;
}
