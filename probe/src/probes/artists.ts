import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
} from "../utils.js";

export async function runArtistProbes(
  config: ProbeConfig,
  appToken: string | null,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];

  const run = async (
    id: string,
    name: string,
    path: string,
    expectedFailures: number[] | null,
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
    const status = expectedFailures
      ? expectedFailureStatus(response.status, expectedFailures)
      : verdict.ok
        ? "PASS"
        : "FAIL_UNEXPECTED";

    results.push(
      buildProbeResult({
        id,
        name,
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: verdict.notes,
      }),
    );
  };

  await run("ART-01", "Get artist", `/artists/${config.probeArtistId}`, null, (response, body) => {
    const artist = body as any;
    const ok = response.ok && Array.isArray(artist?.genres) && typeof artist?.popularity === "number";
    return ok
      ? { ok: true, notes: `Artist ${String(artist.name)} loaded` }
      : { ok: false, notes: "Expected genres and popularity fields" };
  });

  await run(
    "ART-02",
    "Artist top tracks (expected fail)",
    `/artists/${config.probeArtistId}/top-tracks`,
    [404],
    (response) => ({ ok: false, notes: `Expected fail; got ${response.status}` }),
  );

  await run(
    "ART-03",
    "Related artists (expected fail)",
    `/artists/${config.probeArtistId}/related-artists`,
    [403, 404],
    (response) => ({ ok: false, notes: `Expected fail; got ${response.status}` }),
  );

  await run(
    "ART-04",
    "Artist albums",
    `/artists/${config.probeArtistId}/albums?limit=10`,
    null,
    (response, body) => {
      const items = (body as any)?.items;
      const ok = response.ok && Array.isArray(items);
      return ok
        ? { ok: true, notes: `${items.length} albums returned` }
        : { ok: false, notes: "Expected albums items array" };
    },
  );

  return results;
}
