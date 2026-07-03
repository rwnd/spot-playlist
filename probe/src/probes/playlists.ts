import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
  upsertEnvValue,
} from "../utils.js";

interface PlaylistProbeOutput {
  results: ProbeResult[];
  resolvedTestPlaylistId: string | null;
}

function makeSkip(id: string, name: string, path: string, reason: string): ProbeResult {
  return buildProbeResult({
    id,
    name,
    method: "GET",
    path,
    startTime: Date.now(),
    response: null,
    body: null,
    status: "SKIP",
    notes: reason,
  });
}

export async function runPlaylistProbes(
  config: ProbeConfig,
  userToken: string | null,
): Promise<PlaylistProbeOutput> {
  const results: ProbeResult[] = [];
  if (!userToken) {
    return {
      results: [
        makeSkip("PL-01", "Get current user's playlists", "/me/playlists?limit=10", "User token unavailable"),
        makeSkip("PL-02", "Create/reuse test playlist", "/me/playlists", "User token unavailable"),
        makeSkip("PL-03", "Get playlist details", "/playlists/{id}", "User token unavailable"),
        makeSkip("PL-04", "Get playlist items", "/playlists/{id}/items", "User token unavailable"),
        makeSkip("PL-05", "Get playlist tracks old path", "/playlists/{id}/tracks", "User token unavailable"),
        makeSkip("PL-06", "Add items new path", "/playlists/{id}/items", "User token unavailable"),
        makeSkip("PL-07", "Add items old path", "/playlists/{id}/tracks", "User token unavailable"),
        makeSkip("PL-08", "Remove playlist items", "/playlists/{id}/items", "User token unavailable"),
        makeSkip("PL-09", "Reorder playlist items", "/playlists/{id}/items", "User token unavailable"),
        makeSkip("PL-10", "Playlist items pagination", "/playlists/{id}/items?limit=10&offset=0", "User token unavailable"),
        makeSkip("PL-11", "Non-owned playlist items", "/playlists/{id}/items", "User token unavailable"),
      ],
      resolvedTestPlaylistId: null,
    };
  }

  let testPlaylistId = config.testPlaylistId ?? null;
  const trackUri = `spotify:track:${config.probeTrackId}`;
  const addedUris: string[] = [];

  {
    const startTime = Date.now();
    const path = "/me/playlists?limit=10";
    const { response, body, retriedAfterRateLimit } = await callSpotify(
      spotifyUrl(path),
      userToken,
    );
    const items = (body as any)?.items;
    const ok = response.ok && Array.isArray(items);
    results.push(
      buildProbeResult({
        id: "PL-01",
        name: "Get current user's playlists",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? `${items.length} playlists returned` : "Expected items array",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = "/me/playlists";
    let response: Response | null = null;
    let body: unknown = null;
    let status: ProbeResult["status"] = "SKIP";
    let notes = "";

    if (!testPlaylistId) {
      const requestBody = {
        name: "[VibeQueue Probe — DO NOT DELETE]",
        description: "Used by RFC-001 Spotify API capability probe",
        public: false,
      };
      const call = await callSpotify(spotifyUrl(path), userToken, {
        method: "POST",
        body: JSON.stringify(requestBody),
      });
      response = call.response;
      body = call.body;
      const createdId = (body as any)?.id;
      if (response.ok && typeof createdId === "string" && createdId.length > 0) {
        testPlaylistId = createdId;
        await upsertEnvValue(config.envPath, "TEST_PLAYLIST_ID", createdId);
        status = "PASS";
        notes = `Created test playlist ${createdId} and persisted to .env.probe`;
      } else if (call.retriedAfterRateLimit && response.status === 429) {
        status = "RATE_LIMITED";
        notes = "Rate limited while creating test playlist";
      } else {
        status = "FAIL_UNEXPECTED";
        notes = `Expected playlist object with id, got ${response.status}`;
      }
    } else {
      response = new Response(null, { status: 200 });
      body = { id: testPlaylistId };
      status = "PASS";
      notes = `Reused TEST_PLAYLIST_ID=${testPlaylistId}`;
    }

    results.push(
      buildProbeResult({
        id: "PL-02",
        name: "Create playlist (new endpoint)",
        method: "POST",
        path,
        startTime,
        response,
        body,
        status,
        notes,
      }),
    );
  }

  if (!testPlaylistId) {
    return { results, resolvedTestPlaylistId: null };
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const ok = response.ok && Boolean((body as any)?.id);
    results.push(
      buildProbeResult({
        id: "PL-03",
        name: "Get playlist details",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? "Playlist object received" : "Expected playlist details response",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/items`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const ok = response.ok && Array.isArray((body as any)?.items);
    results.push(
      buildProbeResult({
        id: "PL-04",
        name: "Get playlist items (new path)",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? `${(body as any).items.length} items returned` : "Expected items array",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/tracks`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const status = expectedFailureStatus(response.status, [301, 302, 307, 308, 404]);
    results.push(
      buildProbeResult({
        id: "PL-05",
        name: "Get playlist tracks (old path)",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: `Old path response ${response.status}`,
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/items`;
    const uris = [trackUri, trackUri];
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken, {
      method: "POST",
      body: JSON.stringify({ uris }),
    });
    if (response.ok) {
      addedUris.push(...uris);
    }
    const ok = response.status === 201 && typeof (body as any)?.snapshot_id === "string";
    results.push(
      buildProbeResult({
        id: "PL-06",
        name: "Add items to playlist (new path)",
        method: "POST",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? "Added 2 tracks and received snapshot_id" : "Expected 201 and snapshot_id",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/tracks`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken, {
      method: "POST",
      body: JSON.stringify({ uris: [trackUri] }),
    });
    const status = expectedFailureStatus(response.status, [301, 302, 307, 308, 404]);
    results.push(
      buildProbeResult({
        id: "PL-07",
        name: "Add items old path (expected fail)",
        method: "POST",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: `Old path response ${response.status}`,
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/items`;
    const urisForPagination = Array.from({ length: 10 }, () => trackUri);
    const addPageItems = await callSpotify(spotifyUrl(path), userToken, {
      method: "POST",
      body: JSON.stringify({ uris: urisForPagination }),
    });
    if (addPageItems.response.ok) {
      addedUris.push(...urisForPagination);
    }
    const listItems = await callSpotify(
      spotifyUrl(`${path}?limit=10&offset=0`),
      userToken,
    );
    const paginationItems = Array.isArray((listItems.body as any)?.items)
      ? ((listItems.body as any).items as unknown[])
      : [];
    const ok = listItems.response.ok && paginationItems.length > 0;
    results.push(
      buildProbeResult({
        id: "PL-10",
        name: "Playlist items pagination",
        method: "GET",
        path: `${path}?limit=10&offset=0`,
        startTime,
        response: listItems.response,
        body: listItems.body,
        status:
          (addPageItems.retriedAfterRateLimit && addPageItems.response.status === 429) ||
          (listItems.retriedAfterRateLimit && listItems.response.status === 429)
            ? "RATE_LIMITED"
            : ok
              ? "PASS"
              : "FAIL_UNEXPECTED",
        notes: ok
          ? `offset=0 returned ${paginationItems.length} items`
          : "Expected paginated items response",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/items`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken, {
      method: "PUT",
      body: JSON.stringify({ range_start: 0, insert_before: 1 }),
    });
    const ok = response.ok && typeof (body as any)?.snapshot_id === "string";
    results.push(
      buildProbeResult({
        id: "PL-09",
        name: "Update playlist item order",
        method: "PUT",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? "Reorder accepted with snapshot_id" : "Expected snapshot_id from reorder",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${testPlaylistId}/items`;
    const tracks = addedUris.map((uri) => ({ uri }));
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken, {
      method: "DELETE",
      body: JSON.stringify({ tracks }),
    });
    const ok = response.ok;
    results.push(
      buildProbeResult({
        id: "PL-08",
        name: "Remove playlist items",
        method: "DELETE",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok ? `Requested cleanup for ${tracks.length} tracks` : "Cleanup request failed",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/playlists/${config.probePublicPlaylistId}/items`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const hasItems = Object.prototype.hasOwnProperty.call((body as Record<string, unknown>) ?? {}, "items");
    const ok = response.ok;
    results.push(
      buildProbeResult({
        id: "PL-11",
        name: "Playlist items non-owned playlist",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: ok
          ? hasItems
            ? "Response includes items field"
            : "Response omits items field (metadata-only behavior)"
          : `Expected 200, got ${response.status}`,
      }),
    );
  }

  return { results, resolvedTestPlaylistId: testPlaylistId };
}
