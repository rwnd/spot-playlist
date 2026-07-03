import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
} from "../utils.js";

export async function runTrackProbes(
  config: ProbeConfig,
  appToken: string | null,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  let hasAvailableMarkets = false;

  const run = async (
    id: string,
    name: string,
    path: string,
    expectedFailureStatuses: number[] | null,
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
    const status = expectedFailureStatuses
      ? expectedFailureStatus(response.status, expectedFailureStatuses)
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

  await run(
    "TRK-01",
    "Get single track",
    `/tracks/${config.probeTrackId}`,
    null,
    (response, body) => {
      const track = body as any;
      hasAvailableMarkets = Array.isArray(track?.available_markets);
      const ok = response.ok && Boolean(track?.id) && Boolean(track?.name);
      return ok
        ? { ok: true, notes: `Track: ${String(track.name)}` }
        : { ok: false, notes: "Expected track object with id/name" };
    },
  );

  await run(
    "TRK-02",
    "Audio features (expected fail)",
    `/audio-features/${config.probeTrackId}`,
    [403, 404],
    (response) => ({
      ok: false,
      notes: `Expected endpoint to fail; received ${response.status}`,
    }),
  );

  await run(
    "TRK-03",
    "Audio analysis (expected fail)",
    `/audio-analysis/${config.probeTrackId}`,
    [403, 404],
    (response) => ({
      ok: false,
      notes: `Expected endpoint to fail; received ${response.status}`,
    }),
  );

  const startTime = Date.now();
  results.push(
    buildProbeResult({
      id: "TRK-04",
      name: "Track available_markets field",
      method: "DERIVED",
      path: "TRK-01",
      startTime,
      response: new Response(null, { status: 200 }),
      body: { available_markets: hasAvailableMarkets },
      status: "PASS",
      notes: hasAvailableMarkets
        ? "available_markets field present on track object"
        : "available_markets field absent on track object",
    }),
  );

  return results;
}
