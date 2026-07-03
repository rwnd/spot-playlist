import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  spotifyUrl,
} from "../utils.js";

interface SearchProbeOutput {
  results: ProbeResult[];
  previewUrlCoverage: number;
  searchResultCap: number;
}

export async function runSearchProbes(
  config: ProbeConfig,
  appToken: string | null,
): Promise<SearchProbeOutput> {
  const results: ProbeResult[] = [];
  let previewUrlCoverage = 0;
  let searchResultCap = 0;
  let offsetZeroTrackIds: string[] = [];

  const run = async (
    id: string,
    name: string,
    path: string,
    validate: (response: Response, body: unknown) => { ok: boolean; notes: string },
  ) => {
    const startTime = Date.now();
    if (!appToken) {
      results.push(
        buildProbeResult({
          id,
          name,
          method: "GET",
          path,
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "Client credentials token unavailable",
        }),
      );
      return;
    }

    const { response, body, retriedAfterRateLimit } = await callSpotify(
      spotifyUrl(path),
      appToken,
    );
    const verdict = validate(response, body);
    results.push(
      buildProbeResult({
        id,
        name,
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429
          ? "RATE_LIMITED"
          : verdict.ok
            ? "PASS"
            : "FAIL_UNEXPECTED",
        notes: verdict.notes,
      }),
    );
  };

  await run(
    "SRCH-01",
    "Basic track search",
    "/search?q=bohemian+rhapsody&type=track&limit=10",
    (response, body) => {
      const items = (body as any)?.tracks?.items;
      const count = Array.isArray(items) ? items.length : 0;
      if (!response.ok || count < 1) {
        return { ok: false, notes: `Expected tracks.items with at least 1 item` };
      }
      const withPreview = items.filter((item: any) => Boolean(item?.preview_url)).length;
      previewUrlCoverage = count === 0 ? 0 : withPreview / count;
      return { ok: true, notes: `${count} tracks returned, preview coverage ${withPreview}/${count}` };
    },
  );

  await run("SRCH-02", "Search result cap", "/search?q=love&type=track&limit=50", (response, body) => {
    const items = (body as any)?.tracks?.items;
    const count = Array.isArray(items) ? items.length : 0;
    searchResultCap = count;
    if (!response.ok) {
      return { ok: false, notes: `Expected 200, got ${response.status}` };
    }
    return {
      ok: count <= 10,
      notes: `limit=50 returned ${count} items${count <= 10 ? " (cap enforced)" : ""}`,
    };
  });

  {
    const startTime = Date.now();
    const path = "/search?q=love&type=track&limit=10&offset=10";
    if (!appToken) {
      results.push(
        buildProbeResult({
          id: "SRCH-03",
          name: "Search pagination",
          method: "GET",
          path,
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "Client credentials token unavailable",
        }),
      );
    } else {
      const baseline = await callSpotify(
        spotifyUrl("/search?q=love&type=track&limit=10&offset=0"),
        appToken,
      );
      const paginated = await callSpotify(spotifyUrl(path), appToken);
      const baselineItems = (baseline.body as any)?.tracks?.items;
      const paginatedItems = (paginated.body as any)?.tracks?.items;
      offsetZeroTrackIds = Array.isArray(baselineItems)
        ? baselineItems.map((item: any) => String(item?.id)).filter(Boolean)
        : [];
      const paginatedIds = Array.isArray(paginatedItems)
        ? paginatedItems.map((item: any) => String(item?.id)).filter(Boolean)
        : [];
      const overlap = paginatedIds.filter((id: string) =>
        offsetZeroTrackIds.includes(id),
      ).length;
      const ok =
        baseline.response.ok &&
        paginated.response.ok &&
        paginatedIds.length > 0 &&
        overlap < paginatedIds.length;
      results.push(
        buildProbeResult({
          id: "SRCH-03",
          name: "Search pagination",
          method: "GET",
          path,
          startTime,
          response: paginated.response,
          body: paginated.body,
          status:
            (baseline.retriedAfterRateLimit && baseline.response.status === 429) ||
            (paginated.retriedAfterRateLimit && paginated.response.status === 429)
              ? "RATE_LIMITED"
              : ok
                ? "PASS"
                : "FAIL_UNEXPECTED",
          notes: ok
            ? `offset=10 returned ${paginatedIds.length}, overlap=${overlap}`
            : `Pagination check failed (baseline=${baseline.response.status}, page=${paginated.response.status})`,
        }),
      );
    }
  }

  await run(
    "SRCH-04",
    "Search by ISRC",
    `/search?q=isrc:${encodeURIComponent(config.probeTrackIsrc)}&type=track`,
    (response, body) => {
      const items = (body as any)?.tracks?.items;
      const found = Array.isArray(items) && items.some((item: any) => item?.external_ids?.isrc === config.probeTrackIsrc);
      return response.ok && found
        ? { ok: true, notes: `Found track with ISRC ${config.probeTrackIsrc}` }
        : { ok: false, notes: "Known ISRC not found in results" };
    },
  );

  await run("SRCH-05", "Artist search", "/search?q=radiohead&type=artist", (response, body) => {
    const artist = (body as any)?.artists?.items?.[0];
    const ok = response.ok && artist && artist.id && Array.isArray(artist.genres);
    return ok
      ? { ok: true, notes: `Top artist ${artist.name}` }
      : { ok: false, notes: "Expected artist object with id and genres" };
  });

  await run(
    "SRCH-06",
    "Multi-type search",
    "/search?q=ok+computer&type=track,album,artist",
    (response, body) => {
      const hasAll = Boolean((body as any)?.tracks && (body as any)?.albums && (body as any)?.artists);
      return response.ok && hasAll
        ? { ok: true, notes: "tracks/albums/artists all present" }
        : { ok: false, notes: "Expected tracks, albums, artists keys" };
    },
  );

  await run(
    "SRCH-07",
    "Market filter",
    "/search?q=radiohead&type=track&market=IN",
    (response, body) => {
      const count = Array.isArray((body as any)?.tracks?.items)
        ? (body as any).tracks.items.length
        : 0;
      return response.ok && count > 0
        ? { ok: true, notes: `${count} tracks returned for market IN` }
        : { ok: false, notes: "Expected non-empty results for market IN" };
    },
  );

  {
    const derivedStart = Date.now();
    results.push(
      buildProbeResult({
        id: "SRCH-08",
        name: "Preview URL presence",
        method: "DERIVED",
        path: "SRCH-01",
        startTime: derivedStart,
        response: new Response(null, { status: 200 }),
        body: { previewUrlCoverage },
        status: "PASS",
        notes: `preview_url coverage ratio ${(previewUrlCoverage * 100).toFixed(1)}%`,
      }),
    );
  }

  return {
    results,
    previewUrlCoverage,
    searchResultCap,
  };
}
