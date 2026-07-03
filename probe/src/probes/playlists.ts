import { writeEnvValue } from '../auth.js';
import { spotifyFetch } from '../http.js';
import { makeResult, skipResult, statusForExpectedFailure, statusForExpectedSuccess } from '../result.js';
import { endpointProbe, getNestedArray } from './common.js';
import type { ProbeContext, ProbeResult } from '../types.js';

interface PlaylistResponse {
  id?: string;
  snapshot_id?: string;
  items?: unknown[];
  [key: string]: unknown;
}

const FALLBACK_TRACK_URIS = [
  'spotify:track:4u7EnebtmKWzUH433cf5Qv',
  'spotify:track:6b2oQwSGFkzsMtQruIWm2p',
];

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  if (!context.userToken) {
    return [
      skipResult('PL-01', 'PLAYLISTS', "Get current user's playlists", 'GET', '/me/playlists?limit=10', 'User token unavailable.'),
      skipResult('PL-02', 'PLAYLISTS', 'Create playlist (new endpoint, own user)', 'POST', '/me/playlists', 'User token unavailable.'),
      skipResult('PL-03', 'PLAYLISTS', 'Get playlist details', 'GET', '/playlists/{id}', 'User token unavailable.'),
      skipResult('PL-04', 'PLAYLISTS', 'Get playlist items (new path)', 'GET', '/playlists/{id}/items', 'User token unavailable.'),
      skipResult('PL-05', 'PLAYLISTS', 'Get playlist tracks (old path, expect fail)', 'GET', '/playlists/{id}/tracks', 'User token unavailable.'),
      skipResult('PL-06', 'PLAYLISTS', 'Add items to playlist (new path)', 'POST', '/playlists/{id}/items', 'User token unavailable.'),
      skipResult('PL-07', 'PLAYLISTS', 'Add items (old path, expect fail)', 'POST', '/playlists/{id}/tracks', 'User token unavailable.'),
      skipResult('PL-08', 'PLAYLISTS', 'Remove playlist items', 'DELETE', '/playlists/{id}/items', 'User token unavailable.'),
      skipResult('PL-09', 'PLAYLISTS', 'Update playlist items order', 'PUT', '/playlists/{id}/items', 'User token unavailable.'),
      skipResult('PL-10', 'PLAYLISTS', 'Playlist items pagination', 'GET', '/playlists/{id}/items?limit=10&offset=0', 'User token unavailable.'),
      skipResult('PL-11', 'PLAYLISTS', 'Playlist items for non-owned playlist', 'GET', '/playlists/{public_playlist_id}/items', 'User token unavailable.'),
    ];
  }

  const results: ProbeResult[] = [];
  results.push(
    await endpointProbe({
      id: 'PL-01',
      section: 'PLAYLISTS',
      name: "Get current user's playlists",
      method: 'GET',
      path: '/me/playlists?limit=10',
      token: context.userToken,
      successCondition: (body) => Array.isArray(body?.items),
      notes: (body) => `Returned ${getNestedArray(body, ['items']).length} playlists.`,
    }),
  );

  results.push(await ensureTestPlaylist(context));
  const playlistId = context.shared.testPlaylistId ?? context.config.testPlaylistId;
  if (!playlistId) {
    results.push(
      skipResult('PL-03', 'PLAYLISTS', 'Get playlist details', 'GET', '/playlists/{id}', 'Test playlist unavailable.'),
      skipResult('PL-04', 'PLAYLISTS', 'Get playlist items (new path)', 'GET', '/playlists/{id}/items', 'Test playlist unavailable.'),
      skipResult('PL-05', 'PLAYLISTS', 'Get playlist tracks (old path, expect fail)', 'GET', '/playlists/{id}/tracks', 'Test playlist unavailable.'),
      skipResult('PL-06', 'PLAYLISTS', 'Add items to playlist (new path)', 'POST', '/playlists/{id}/items', 'Test playlist unavailable.'),
      skipResult('PL-07', 'PLAYLISTS', 'Add items (old path, expect fail)', 'POST', '/playlists/{id}/tracks', 'Test playlist unavailable.'),
      skipResult('PL-08', 'PLAYLISTS', 'Remove playlist items', 'DELETE', '/playlists/{id}/items', 'Test playlist unavailable.'),
      skipResult('PL-09', 'PLAYLISTS', 'Update playlist items order', 'PUT', '/playlists/{id}/items', 'Test playlist unavailable.'),
      skipResult('PL-10', 'PLAYLISTS', 'Playlist items pagination', 'GET', '/playlists/{id}/items?limit=10&offset=0', 'Test playlist unavailable.'),
      skipResult('PL-11', 'PLAYLISTS', 'Playlist items for non-owned playlist', 'GET', '/playlists/{public_playlist_id}/items', 'Test playlist unavailable.'),
    );
    return results;
  }

  results.push(
    await endpointProbe({
      id: 'PL-03',
      section: 'PLAYLISTS',
      name: 'Get playlist details',
      method: 'GET',
      path: `/playlists/${playlistId}`,
      token: context.userToken,
      successCondition: (body) => Boolean(body?.id),
      notes: (body) => `Playlist=${String(body?.name ?? 'unknown')}.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'PL-04',
      section: 'PLAYLISTS',
      name: 'Get playlist items (new path)',
      method: 'GET',
      path: `/playlists/${playlistId}/items`,
      token: context.userToken,
      successCondition: (body) => Array.isArray(body?.items),
      notes: (body) => `Returned ${getNestedArray(body, ['items']).length} playlist items.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'PL-05',
      section: 'PLAYLISTS',
      name: 'Get playlist tracks (old path, expect fail)',
      method: 'GET',
      path: `/playlists/${playlistId}/tracks`,
      token: context.userToken,
      expectFailure: true,
      expectedStatuses: [301, 302, 307, 308, 404],
      notes: (_body, httpStatus) => `Old tracks path response status=${httpStatus ?? 'none'}.`,
    }),
  );

  const addUris = [context.shared.searchTrackUri, ...FALLBACK_TRACK_URIS].filter(Boolean).slice(0, 2) as string[];
  context.shared.addedTrackUris = addUris;
  results.push(await playlistWriteProbe(context, 'PL-06', 'Add items to playlist (new path)', 'POST', `/playlists/${playlistId}/items`, { uris: addUris }, false));
  results.push(await playlistWriteProbe(context, 'PL-07', 'Add items (old path, expect fail)', 'POST', `/playlists/${playlistId}/tracks`, { uris: addUris }, true));
  results.push(await playlistWriteProbe(context, 'PL-09', 'Update playlist items order', 'PUT', `/playlists/${playlistId}/items`, { range_start: 0, insert_before: 1, range_length: 1 }, false));
  results.push(
    await endpointProbe({
      id: 'PL-10',
      section: 'PLAYLISTS',
      name: 'Playlist items pagination',
      method: 'GET',
      path: `/playlists/${playlistId}/items?limit=10&offset=0`,
      token: context.userToken,
      successCondition: (body) => Array.isArray(body?.items),
      notes: (body) => `Returned ${getNestedArray(body, ['items']).length} items at offset=0.`,
    }),
  );
  results.push(
    await endpointProbe({
      id: 'PL-11',
      section: 'PLAYLISTS',
      name: 'Playlist items for non-owned playlist',
      method: 'GET',
      path: `/playlists/${context.config.probePublicPlaylistId}/items`,
      token: context.userToken,
      successCondition: (body) => Boolean(body),
      notes: (body) => `Response keys: ${Object.keys(body ?? {}).join(', ') || 'none'}; items=${Array.isArray(body?.items) ? body.items.length : 'absent'}.`,
    }),
  );
  results.push(await removePlaylistItems(context, playlistId, addUris));

  return results;
}

async function ensureTestPlaylist(context: ProbeContext): Promise<ProbeResult> {
  if (context.config.testPlaylistId) {
    context.shared.testPlaylistId = context.config.testPlaylistId;
    return makeResult({
      id: 'PL-02',
      section: 'PLAYLISTS',
      name: 'Create playlist (new endpoint, own user)',
      method: 'POST',
      path: '/me/playlists',
      status: 'PASS',
      notes: `Reusing TEST_PLAYLIST_ID=${context.config.testPlaylistId}; creation not repeated.`,
    });
  }

  const response = await spotifyFetch<PlaylistResponse>('/me/playlists', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${context.userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: '[VibeQueue Probe - DO NOT DELETE]',
      description: 'Dedicated playlist for VibeQueue Spotify API capability probes.',
      public: false,
    }),
  });
  const playlistId = response.body?.id;
  if (playlistId) {
    context.shared.testPlaylistId = playlistId;
    await writeEnvValue(context.config.envPath, 'TEST_PLAYLIST_ID', playlistId);
  }

  return makeResult({
    id: 'PL-02',
    section: 'PLAYLISTS',
    name: 'Create playlist (new endpoint, own user)',
    method: 'POST',
    path: '/me/playlists',
    status: statusForExpectedSuccess(response.httpStatus >= 200 && response.httpStatus < 300, Boolean(playlistId), response.rateLimited),
    httpStatus: response.httpStatus,
    latencyMs: response.latencyMs,
    responseShape: response.responseShape,
    errorBody: response.httpStatus >= 200 && response.httpStatus < 300 ? null : response.body,
    notes: playlistId ? `Created test playlist ${playlistId} and wrote TEST_PLAYLIST_ID to .env.probe.` : 'Playlist creation failed.',
  });
}

async function playlistWriteProbe(
  context: ProbeContext,
  id: string,
  name: string,
  method: 'POST' | 'PUT',
  path: string,
  body: unknown,
  expectFailure: boolean,
): Promise<ProbeResult> {
  const response = await spotifyFetch<PlaylistResponse>(path, {
    method,
    headers: {
      Authorization: `Bearer ${context.userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const ok = response.httpStatus >= 200 && response.httpStatus < 300;
  if (response.body?.snapshot_id) {
    context.shared.playlistSnapshotId = response.body.snapshot_id;
  }

  return makeResult({
    id,
    section: 'PLAYLISTS',
    name,
    method,
    path,
    status: expectFailure
      ? statusForExpectedFailure(ok, response.httpStatus, [403, 404], response.rateLimited)
      : statusForExpectedSuccess(ok, Boolean(response.body?.snapshot_id), response.rateLimited),
    httpStatus: response.httpStatus,
    latencyMs: response.latencyMs,
    responseShape: ok ? response.responseShape : null,
    errorBody: ok ? null : response.body,
    notes: response.body?.snapshot_id ? `snapshot_id=${response.body.snapshot_id}` : `HTTP ${response.httpStatus}.`,
  });
}

async function removePlaylistItems(context: ProbeContext, playlistId: string, uris: string[]): Promise<ProbeResult> {
  const response = await spotifyFetch<PlaylistResponse>(`/playlists/${playlistId}/items`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${context.userToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      tracks: uris.map((uri) => ({ uri })),
      snapshot_id: context.shared.playlistSnapshotId,
    }),
  });
  const ok = response.httpStatus >= 200 && response.httpStatus < 300;

  return makeResult({
    id: 'PL-08',
    section: 'PLAYLISTS',
    name: 'Remove playlist items',
    method: 'DELETE',
    path: `/playlists/${playlistId}/items`,
    status: statusForExpectedSuccess(ok, Boolean(response.body?.snapshot_id) || ok, response.rateLimited),
    httpStatus: response.httpStatus,
    latencyMs: response.latencyMs,
    responseShape: ok ? response.responseShape : null,
    errorBody: ok ? null : response.body,
    notes: ok ? `Removed ${uris.length} probe tracks.` : `Cleanup failed with HTTP ${response.httpStatus}.`,
  });
}
