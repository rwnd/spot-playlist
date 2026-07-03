import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS, classifyStatus } from '../http.js';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ENV_PROBE_PATH = join(__dirname, '..', '..', '..', '.env.probe');

const BASE = 'https://api.spotify.com/v1';

function updateEnvProbe(key: string, value: string): void {
  if (!existsSync(ENV_PROBE_PATH)) return;
  const content = readFileSync(ENV_PROBE_PATH, 'utf-8');
  const lines = content.split('\n');
  const idx = lines.findIndex(l => l.startsWith(`${key}=`));
  if (idx >= 0) {
    lines[idx] = `${key}=${value}`;
  } else {
    lines.push(`${key}=${value}`);
  }
  writeFileSync(ENV_PROBE_PATH, lines.join('\n'));
}

export async function runPlaylistProbes(
  config: ProbeConfig,
  token: string,
  userId: string | null,
): Promise<{ results: ProbeResult[]; testPlaylistId: string | null }> {
  const results: ProbeResult[] = [];
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  let testPlaylistId = config.testPlaylistId;
  const addedTrackUris: string[] = [];

  async function skip(id: string, name: string, reason: string): Promise<void> {
    results.push({
      id, name, method: '', path: '',
      status: 'SKIP',
      httpStatus: null, latencyMs: 0,
      responseShape: null, errorBody: null,
      notes: reason,
      timestamp: new Date().toISOString(),
    });
  }

  // PL-01: Get current user's playlists
  {
    const probeId = 'PL-01';
    const url = `${BASE}/me/playlists?limit=10`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const items = body['items'];
      const count = Array.isArray(items) ? items.length : 0;

      results.push({
        id: probeId,
        name: "Get current user's playlists",
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok ? `${count} playlist(s) returned` : `Expected 200, got ${httpStatus}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: "Get current user's playlists",
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  // PL-02: Create playlist via /me/playlists (new Feb 2026 path)
  if (!userId) {
    await skip('PL-02', 'Create playlist (new path: /me/playlists)', 'No userId — AUTH-03 skipped');
  } else if (!testPlaylistId) {
    const probeId = 'PL-02';
    const url = `${BASE}/me/playlists`;
    const start = Date.now();
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: '[VibeQueue Probe — DO NOT DELETE]',
          description: 'Auto-created by RFC-001 probe. Safe to delete after probe run.',
          public: false,
        }),
      });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      if ((res.status === 200 || res.status === 201) && typeof body['id'] === 'string') {
        testPlaylistId = body['id'] as string;
        updateEnvProbe('TEST_PLAYLIST_ID', testPlaylistId);
        results.push({
          id: probeId,
          name: 'Create playlist via POST /me/playlists (new Feb 2026 path)',
          method: 'POST',
          path: url,
          status: 'PASS',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: shapeOf(body),
          errorBody: null,
          notes: `Playlist created: id=${testPlaylistId}, written to .env.probe`,
          timestamp: new Date().toISOString(),
        });
      } else {
        results.push({
          id: probeId,
          name: 'Create playlist via POST /me/playlists (new Feb 2026 path)',
          method: 'POST',
          path: url,
          status: classifyStatus(httpStatus, true),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: `Expected 200/201 + id, got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Create playlist via POST /me/playlists',
        method: 'POST',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  } else {
    results.push({
      id: 'PL-02',
      name: 'Create playlist via POST /me/playlists (new Feb 2026 path)',
      method: 'POST',
      path: `${BASE}/me/playlists`,
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: `TEST_PLAYLIST_ID already set (${testPlaylistId}) — skipping create`,
      timestamp: new Date().toISOString(),
    });
  }

  if (!testPlaylistId) {
    // Without a test playlist, skip all write probes
    for (const id of ['PL-03', 'PL-04', 'PL-05', 'PL-06', 'PL-07', 'PL-08', 'PL-09', 'PL-10']) {
      await skip(id, `Playlist probe ${id}`, 'No TEST_PLAYLIST_ID available');
    }
  } else {
    const playlistId = testPlaylistId;

    // PL-03: Get playlist details
    {
      const probeId = 'PL-03';
      const url = `${BASE}/playlists/${playlistId}`;
      const start = Date.now();
      try {
        const res = await fetch(url, { headers });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        results.push({
          id: probeId,
          name: 'Get playlist details',
          method: 'GET',
          path: url,
          status: classifyStatus(httpStatus, true),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: res.ok ? `name: "${body['name']}", tracks: ${(body['tracks'] as Record<string, unknown>)?.['total']}` : `Got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Get playlist details',
          method: 'GET',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-04: Get playlist items (new /items path)
    {
      const probeId = 'PL-04';
      const url = `${BASE}/playlists/${playlistId}/items`;
      const start = Date.now();
      try {
        const res = await fetch(url, { headers });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        const items = body['items'];
        const count = Array.isArray(items) ? items.length : 0;
        results.push({
          id: probeId,
          name: 'Get playlist items via /items (new Feb 2026 path)',
          method: 'GET',
          path: url,
          status: classifyStatus(httpStatus, true),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: res.ok ? `${count} item(s) in playlist` : `Expected 200, got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Get playlist items via /items',
          method: 'GET',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-05: Get playlist tracks (old /tracks path — expect FAIL or redirect)
    {
      const probeId = 'PL-05';
      const url = `${BASE}/playlists/${playlistId}/tracks`;
      const start = Date.now();
      try {
        const res = await fetch(url, { headers });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        // Old path — we expect 404, but document whatever we get
        results.push({
          id: probeId,
          name: 'Get playlist tracks via /tracks (old path — expect 404)',
          method: 'GET',
          path: url,
          status: classifyStatus(httpStatus, false),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: `Old path — got ${httpStatus}: ${JSON.stringify(body)}`,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Get playlist tracks via /tracks (old path)',
          method: 'GET',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-06: Add items to playlist (new /items path)
    const trackUrisToAdd = [
      `spotify:track:${config.trackId}`,
    ];
    {
      const probeId = 'PL-06';
      const url = `${BASE}/playlists/${playlistId}/items`;
      const start = Date.now();
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ uris: trackUrisToAdd }),
        });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;

        if (httpStatus === 201 && body['snapshot_id']) {
          addedTrackUris.push(...trackUrisToAdd);
          results.push({
            id: probeId,
            name: 'Add items via POST /playlists/{id}/items (new Feb 2026 path)',
            method: 'POST',
            path: url,
            status: 'PASS',
            httpStatus,
            latencyMs: Date.now() - start,
            responseShape: shapeOf(body),
            errorBody: null,
            notes: `snapshot_id: ${body['snapshot_id']}`,
            timestamp: new Date().toISOString(),
          });
        } else {
          results.push({
            id: probeId,
            name: 'Add items via POST /playlists/{id}/items',
            method: 'POST',
            path: url,
            status: classifyStatus(httpStatus, true),
            httpStatus,
            latencyMs: Date.now() - start,
            responseShape: res.ok ? shapeOf(body) : null,
            errorBody: res.ok ? null : body,
            notes: `Expected 201 + snapshot_id, got ${httpStatus}: ${JSON.stringify(body)}`,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Add items via POST /playlists/{id}/items',
          method: 'POST',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-07: Add items (old /tracks path — expect FAIL)
    {
      const probeId = 'PL-07';
      const url = `${BASE}/playlists/${playlistId}/tracks`;
      const start = Date.now();
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({ uris: trackUrisToAdd }),
        });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        results.push({
          id: probeId,
          name: 'Add items via POST /playlists/{id}/tracks (old path — expect 404)',
          method: 'POST',
          path: url,
          status: classifyStatus(httpStatus, false),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: `Old path — got ${httpStatus}: ${JSON.stringify(body)}`,
          timestamp: new Date().toISOString(),
        });
        // If old path worked, track added items for cleanup
        if (res.ok && body['snapshot_id']) {
          addedTrackUris.push(...trackUrisToAdd);
        }
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Add items via old /tracks path',
          method: 'POST',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-08: Remove playlist items (cleanup)
    {
      const probeId = 'PL-08';
      const url = `${BASE}/playlists/${playlistId}/items`;
      const start = Date.now();
      const tracksToRemove = [...new Set(addedTrackUris)].map(uri => ({ uri }));

      if (tracksToRemove.length === 0) {
        results.push({
          id: probeId,
          name: 'Remove playlist items (cleanup)',
          method: 'DELETE',
          path: url,
          status: 'SKIP',
          httpStatus: null,
          latencyMs: 0,
          responseShape: null,
          errorBody: null,
          notes: 'No items were added — nothing to remove',
          timestamp: new Date().toISOString(),
        });
      } else {
        try {
          const res = await fetch(url, {
            method: 'DELETE',
            headers,
            body: JSON.stringify({ tracks: tracksToRemove }),
          });
          const body = (await res.json()) as Record<string, unknown>;
          const httpStatus = res.status;
          results.push({
            id: probeId,
            name: 'Remove playlist items (cleanup)',
            method: 'DELETE',
            path: url,
            status: classifyStatus(httpStatus, true),
            httpStatus,
            latencyMs: Date.now() - start,
            responseShape: res.ok ? shapeOf(body) : null,
            errorBody: res.ok ? null : body,
            notes: res.ok ? `Removed ${tracksToRemove.length} track(s), snapshot_id: ${body['snapshot_id']}` : `Expected 200, got ${httpStatus}`,
            timestamp: new Date().toISOString(),
          });
        } catch (err) {
          results.push({
            id: probeId,
            name: 'Remove playlist items (cleanup)',
            method: 'DELETE',
            path: url,
            status: 'FAIL_UNEXPECTED',
            httpStatus: null,
            latencyMs: Date.now() - start,
            responseShape: null,
            errorBody: String(err),
            notes: `Network error: ${String(err)}`,
            timestamp: new Date().toISOString(),
          });
        }
        await delay(INTER_PROBE_DELAY_MS);
      }
    }

    // PL-09: Update playlist items order (reorder)
    {
      const probeId = 'PL-09';
      const url = `${BASE}/playlists/${playlistId}/items`;
      const start = Date.now();
      try {
        const res = await fetch(url, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ range_start: 0, insert_before: 1 }),
        });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        results.push({
          id: probeId,
          name: 'Update playlist items order (reorder)',
          method: 'PUT',
          path: url,
          status: classifyStatus(httpStatus, true),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: res.ok ? `snapshot_id: ${body['snapshot_id']}` : `Expected 200, got ${httpStatus}: ${JSON.stringify(body)}`,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Update playlist items order',
          method: 'PUT',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }

    // PL-10: Playlist items pagination
    {
      const probeId = 'PL-10';
      const url = `${BASE}/playlists/${playlistId}/items?limit=10&offset=0`;
      const start = Date.now();
      try {
        const res = await fetch(url, { headers });
        const body = (await res.json()) as Record<string, unknown>;
        const httpStatus = res.status;
        const hasNext = body['next'] !== null && body['next'] !== undefined;
        results.push({
          id: probeId,
          name: 'Playlist items pagination',
          method: 'GET',
          path: url,
          status: classifyStatus(httpStatus, true),
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: res.ok ? `total: ${body['total']}, next: ${hasNext ? 'present' : 'null'}, limit: ${body['limit']}, offset: ${body['offset']}` : `Got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        results.push({
          id: probeId,
          name: 'Playlist items pagination',
          method: 'GET',
          path: url,
          status: 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: String(err),
          notes: `Network error: ${String(err)}`,
          timestamp: new Date().toISOString(),
        });
      }
      await delay(INTER_PROBE_DELAY_MS);
    }
  }

  // PL-11: Playlist items for non-owned playlist (public Spotify playlist)
  {
    const probeId = 'PL-11';
    const url = `${BASE}/playlists/${config.publicPlaylistId}/items`;
    const start = Date.now();
    try {
      const res = await fetch(url, { headers });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;
      const hasItems = 'items' in body;
      results.push({
        id: probeId,
        name: "Playlist items for non-owned public playlist",
        method: 'GET',
        path: url,
        status: classifyStatus(httpStatus, true),
        httpStatus,
        latencyMs: Date.now() - start,
        responseShape: res.ok ? shapeOf(body) : null,
        errorBody: res.ok ? null : body,
        notes: res.ok
          ? `items field: ${hasItems ? 'PRESENT' : 'ABSENT'} — top-level keys: ${Object.keys(body).join(', ')}`
          : `Got ${httpStatus}: ${JSON.stringify(body)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      results.push({
        id: probeId,
        name: 'Playlist items for non-owned public playlist',
        method: 'GET',
        path: url,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  return { results, testPlaylistId };
}
