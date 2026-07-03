import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
} from "../utils.js";

export async function runRecommendationProbe(
  config: ProbeConfig,
  appToken: string | null,
): Promise<ProbeResult[]> {
  const startTime = Date.now();
  const path = `/recommendations?seed_tracks=${config.probeTrackId}&limit=5`;
  if (!appToken) {
    return [
      buildProbeResult({
        id: "REC-01",
        name: "Recommendations (expected fail)",
        method: "GET",
        path,
        startTime,
        response: null,
        body: null,
        status: "SKIP",
        notes: "Client credentials token unavailable",
      }),
    ];
  }

  const { response, body, retriedAfterRateLimit } = await callSpotify(
    spotifyUrl(path),
    appToken,
  );
  const status = expectedFailureStatus(response.status, [403, 404]);
  return [
    buildProbeResult({
      id: "REC-01",
      name: "Recommendations (expected fail)",
      method: "GET",
      path,
      startTime,
      response,
      body,
      status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
      notes: `Expected deprecation failure; got ${response.status}`,
    }),
  ];
}
