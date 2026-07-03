import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { runProbe } from '../runner.js';
import { apiRequest } from '../http.js';
import { persistEnvValue } from '../config.js';

const TEST_PLAYLIST_NAME = '[VibeQueue Probe \u2014 DO NOT DELETE]';

/**
 * PL-01..11 — the write paths the product depends on. All writes go to a
 * dedicated test playlist (auto-created on first run, ID persisted back to
 * .env.probe) and are removed again at the end of the run (RFC-001 §6.5).
 */
export const playlistsSuite: ProbeSuite = {
  category: 'playlists',
  title: 'Playlists',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const token = ctx.userToken;
    const skipNote = 'Skipped: requires Flow B (user) auth';
    const results: ProbeResult[] = [];
    const uri1 = `spotify:track:${ctx.cfg.probeTrackId}`;
    const uri2 = `spotify:track:${ctx.cfg.probeTrackId2}`;

    // PL-01 — MVP blocker: playlist selection UI depends on this
    results.push(
      await runProbe({
        id: 'PL-01',
        name: "Get current user's playlists",
        method: 'GET',
        path: '/me/playlists?limit=10',
        expectation: 'pass',
        token,
        skipNote,
        inspect: (o) => {
          const b = o.body as { items?: Array<{ id?: string; name?: string }>; total?: number };
          if (!Array.isArray(b.items)) return { ok: false, notes: 'No items array in response' };
          // If a previous run created the test playlist but .env.probe was not
          // updated (e.g. CI), recover its ID here instead of creating a dupe.
          const existing = b.items.find((p) => p.name === TEST_PLAYLIST_NAME);
          if (existing?.id && !ctx.cfg.testPlaylistId) ctx.artifacts.testPlaylistId = existing.id;
          return { ok: true, notes: `${b.items.length} playlists returned (total: ${b.total ?? '?'})` };
        },
      }),
    );

    // PL-02 — create test playlist via the NEW endpoint (POST /me/playlists,
    // replacement for the removed POST /users/{id}/playlists). Only creates
    // when no test playlist exists yet; otherwise verifies reuse.
    let playlistId = ctx.cfg.testPlaylistId ?? ctx.artifacts.testPlaylistId ?? null;
    if (playlistId !== null) {
      const r: ProbeResult = {
        id: 'PL-02',
        name: 'Create playlist (new endpoint)',
        method: 'POST',
        path: '/me/playlists',
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: `Skipped creation: reusing existing test playlist ${playlistId}`,
        timestamp: new Date().toISOString(),
      };
      results.push(r);
      console.log(`\u25CB ${r.id.padEnd(8)} ${r.name.padEnd(38)} [---]     0ms`);
      console.log(`  \u2192 ${r.notes}`);
    } else {
      const createBody = {
        name: TEST_PLAYLIST_NAME,
        public: false,
        description: 'Ephemeral playlist used by the VibeQueue API capability probe. Safe to leave; contents are cleaned up after every run.',
      };
      const r2 = await runProbe({
        id: 'PL-02',
        name: 'Create playlist (new endpoint)',
        method: 'POST',
        path: '/me/playlists',
        expectation: 'pass',
        token,
        skipNote,
        jsonBody: createBody,
        inspect: (o) => {
          const b = o.body as { id?: string };
          if (!b.id) return { ok: false, notes: 'No playlist id in response' };
          playlistId = b.id;
          return { ok: true, notes: `Created test playlist ${b.id}` };
        },
      });
      results.push(r2);

      // Ground-truth fallback: if the new path is not live yet, try the old
      // POST /users/{id}/playlists so the rest of the suite can still run.
      // Documented on PL-02's notes — this is exactly the kind of divergence
      // from the migration notes the probe exists to catch.
      if (playlistId === null && token && ctx.artifacts.userId) {
        const old = await apiRequest(`/users/${encodeURIComponent(ctx.artifacts.userId)}/playlists`, {
          method: 'POST',
          token,
          jsonBody: createBody,
        });
        const oldBody = old.body as { id?: string } | null;
        if (old.status !== null && old.status < 300 && oldBody?.id) {
          playlistId = oldBody.id;
          r2.notes += ` | OLD path POST /users/{id}/playlists STILL WORKS (HTTP ${old.status}) — created ${playlistId}. Migration not enforced; update capability assumptions.`;
          console.log(`  \u2192 fallback: old create path worked (HTTP ${old.status})`);
        } else {
          r2.notes += ` | Old path fallback also failed (HTTP ${old.status}). Remaining playlist probes will be skipped.`;
        }
      }

      if (playlistId !== null && ctx.cfg.testPlaylistId === null) {
        persistEnvValue(ctx.cfg.envFilePath, 'TEST_PLAYLIST_ID', playlistId);
        console.log(`  \u2192 TEST_PLAYLIST_ID=${playlistId} written back to .env.probe`);
      }
    }
    ctx.artifacts.testPlaylistId = playlistId ?? undefined;

    // Token for probes that need BOTH user auth and a test playlist.
    const plToken = playlistId !== null ? token : null;
    const plSkipNote = token === null ? skipNote : 'Skipped: no test playlist available (PL-02 failed)';

    // PL-03 — playlist details
    results.push(
      await runProbe({
        id: 'PL-03',
        name: 'Get playlist details',
        method: 'GET',
        path: `/playlists/${playlistId}`,
        expectation: 'pass',
        token: plToken,
        skipNote: plSkipNote,
        inspect: (o) => {
          const b = o.body as { name?: string; snapshot_id?: string };
          return { ok: !!b.name, notes: `name: "${b.name}", snapshot_id present: ${!!b.snapshot_id}` };
        },
      }),
    );

    // PL-04 — items via NEW path (renamed from /tracks in Feb 2026)
    results.push(
      await runProbe({
        id: 'PL-04',
        name: 'Get playlist items (new /items path)',
        method: 'GET',
        path: `/playlists/${playlistId}/items`,
        expectation: 'pass',
        token: plToken,
        skipNote: plSkipNote,
        inspect: (o) => {
          const b = o.body as { items?: unknown[] };
          return { ok: Array.isArray(b.items), notes: `${b.items?.length ?? 0} items` };
        },
      }),
    );

    // PL-05 — items via OLD path: document whether it 404s, redirects, or still works
    results.push(
      await runProbe({
        id: 'PL-05',
        name: 'Get playlist tracks (old /tracks path)',
        method: 'GET',
        path: `/playlists/${playlistId}/tracks`,
        expectation: 'document',
        token: plToken,
        skipNote: plSkipNote,
        inspect: (o) => ({
          ok: true,
          notes: `OLD path still returns HTTP ${o.status} — rename not enforced yet, but product code must use /items`,
        }),
      }),
    );

    // PL-06 — MVP blocker: add items via NEW path
    ctx.artifacts.addedTrackUris = [];
    const r6 = await runProbe({
      id: 'PL-06',
      name: 'Add items to playlist (new path)',
      method: 'POST',
      path: `/playlists/${playlistId}/items`,
      expectation: 'pass',
      token: plToken,
      skipNote: plSkipNote,
      jsonBody: { uris: [uri1, uri2] },
      inspect: (o) => {
        const b = o.body as { snapshot_id?: string };
        if (!b.snapshot_id) return { ok: false, notes: '2xx but no snapshot_id in response' };
        ctx.artifacts.addedTrackUris!.push(uri1, uri2);
        ctx.artifacts.addItemsPathWorking = '/items';
        return { ok: true, notes: `2 tracks added, snapshot_id: ${b.snapshot_id.slice(0, 12)}...` };
      },
    });
    results.push(r6);

    // PL-07 — add via OLD path: expected dead. If it works, that's the actual
    // write path and PL-06's blocker verdict needs human review — flag loudly.
    const r7 = await runProbe({
      id: 'PL-07',
      name: 'Add items (old /tracks path, expected fail)',
      method: 'POST',
      path: `/playlists/${playlistId}/tracks`,
      expectation: 'fail',
      token: plToken,
      skipNote: plSkipNote,
      jsonBody: { uris: [uri1] },
      inspect: (o) => {
        const b = o.body as { snapshot_id?: string };
        if (b.snapshot_id) {
          ctx.artifacts.addedTrackUris!.push(uri1);
          ctx.artifacts.addItemsPathWorking ??= '/tracks';
          return { ok: true, notes: 'OLD write path STILL WORKS — migration not enforced yet' };
        }
        return { ok: true, notes: `2xx without snapshot_id (HTTP ${o.status})` };
      },
    });
    results.push(r7);
    if (r6.status === 'FAIL_UNEXPECTED' && ctx.artifacts.addItemsPathWorking === '/tracks') {
      r6.notes += ' | NOTE: old /tracks write path works (PL-07) — writes are possible, but only via the deprecated path';
    }

    // PL-09 — reorder items (runs before cleanup so the playlist has 2+ items)
    results.push(
      await runProbe({
        id: 'PL-09',
        name: 'Update playlist items order',
        method: 'PUT',
        path: `/playlists/${playlistId}/items`,
        expectation: 'pass',
        token: ctx.artifacts.addedTrackUris.length >= 2 ? plToken : null,
        skipNote:
          plToken === null ? plSkipNote : 'Skipped: fewer than 2 items in test playlist (PL-06 add failed)',
        jsonBody: { range_start: 0, insert_before: 2, range_length: 1 },
        inspect: (o) => {
          const b = o.body as { snapshot_id?: string };
          return { ok: !!b.snapshot_id, notes: b.snapshot_id ? 'Reorder accepted, snapshot_id returned' : 'No snapshot_id' };
        },
      }),
    );

    // PL-10 — pagination on playlist items (limit=1&offset=1 exercises it with 2 items)
    results.push(
      await runProbe({
        id: 'PL-10',
        name: 'Playlist items pagination',
        method: 'GET',
        path: `/playlists/${playlistId}/items?limit=1&offset=1`,
        expectation: 'pass',
        token: plToken,
        skipNote: plSkipNote,
        inspect: (o) => {
          const b = o.body as { items?: unknown[]; total?: number; limit?: number; offset?: number };
          return {
            ok: Array.isArray(b.items),
            notes: `limit/offset honored: limit=${b.limit}, offset=${b.offset}, total=${b.total}, returned=${b.items?.length}`,
          };
        },
      }),
    );

    // PL-08 — remove items (doubles as cleanup of everything added this run)
    const urisToRemove = [...new Set(ctx.artifacts.addedTrackUris)];
    const r8 = await runProbe({
      id: 'PL-08',
      name: 'Remove playlist items (cleanup)',
      method: 'DELETE',
      path: `/playlists/${playlistId}/items`,
      expectation: 'pass',
      token: urisToRemove.length > 0 ? plToken : null,
      skipNote: plToken === null ? plSkipNote : 'Skipped: nothing was added this run, nothing to remove',
      jsonBody: { tracks: urisToRemove.map((uri) => ({ uri })) },
      inspect: (o) => {
        const b = o.body as { snapshot_id?: string };
        return {
          ok: !!b.snapshot_id,
          notes: `${urisToRemove.length} track(s) removed — test playlist restored to empty`,
        };
      },
    });
    results.push(r8);

    // Cleanup fallback: never leave probe tracks behind. If the new DELETE
    // path failed, remove via the old path (not recorded as a probe).
    if (r8.status === 'FAIL_UNEXPECTED' && plToken && urisToRemove.length > 0) {
      const old = await apiRequest(`/playlists/${playlistId}/tracks`, {
        method: 'DELETE',
        token: plToken,
        jsonBody: { tracks: urisToRemove.map((uri) => ({ uri })) },
      });
      const ok = old.status !== null && old.status < 300;
      r8.notes += ok
        ? ' | Cleanup completed via OLD /tracks path instead'
        : ` | Cleanup fallback ALSO failed (HTTP ${old.status}) — test playlist may still contain probe tracks`;
      console.log(`  \u2192 cleanup fallback via old path: ${ok ? 'succeeded' : `failed (HTTP ${old.status})`}`);
    }

    // PL-11 — items of a non-owned (Spotify-owned) playlist. Per Feb 2026
    // notes the `items` field should be absent for non-owned playlists —
    // document the exact shape either way.
    results.push(
      await runProbe({
        id: 'PL-11',
        name: 'Items of non-owned playlist',
        method: 'GET',
        path: `/playlists/${ctx.cfg.probePublicPlaylistId}/items`,
        expectation: 'document',
        token,
        skipNote,
        inspect: (o) => {
          const b = o.body as { items?: unknown[] };
          return {
            ok: true,
            notes: Array.isArray(b.items)
              ? `items PRESENT for non-owned playlist (${b.items.length} returned) — restriction not applied`
              : 'items field ABSENT for non-owned playlist — only metadata returned, as Feb 2026 notes predicted',
          };
        },
      }),
    );

    return results;
  },
};
