import { ProbeConfig, ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
} from "../utils.js";

export async function runLibraryProbes(
  config: ProbeConfig,
  userToken: string | null,
): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  if (!userToken) {
    return [
      buildProbeResult({
        id: "LIB-01",
        name: "Get saved tracks",
        method: "GET",
        path: "/me/tracks?limit=10",
        startTime: Date.now(),
        response: null,
        body: null,
        status: "SKIP",
        notes: "User token unavailable",
      }),
      buildProbeResult({
        id: "LIB-02",
        name: "Check saved tracks unified endpoint",
        method: "GET",
        path: `/me/library/contains?ids=${config.probeTrackId}`,
        startTime: Date.now(),
        response: null,
        body: null,
        status: "SKIP",
        notes: "User token unavailable",
      }),
      buildProbeResult({
        id: "LIB-03",
        name: "Old saved tracks contains (expected fail)",
        method: "GET",
        path: `/me/tracks/contains?ids=${config.probeTrackId}`,
        startTime: Date.now(),
        response: null,
        body: null,
        status: "SKIP",
        notes: "User token unavailable",
      }),
    ];
  }

  {
    const startTime = Date.now();
    const path = "/me/tracks?limit=10";
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const ok = response.ok && Array.isArray((body as any)?.items);
    results.push(
      buildProbeResult({
        id: "LIB-01",
        name: "Get saved tracks",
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
        notes: ok ? `${(body as any).items.length} saved tracks returned` : "Expected items array",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/me/library/contains?ids=${config.probeTrackId}`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const ok = response.ok && Array.isArray(body) && typeof body[0] === "boolean";
    results.push(
      buildProbeResult({
        id: "LIB-02",
        name: "Check saved tracks unified endpoint",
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
        notes: ok ? `Contains result: ${String(body[0])}` : "Expected boolean array response",
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = `/me/tracks/contains?ids=${config.probeTrackId}`;
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), userToken);
    const status = expectedFailureStatus(response.status, [404]);
    results.push(
      buildProbeResult({
        id: "LIB-03",
        name: "Old saved tracks contains (expected fail)",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: `Old endpoint response ${response.status}`,
      }),
    );
  }

  return results;
}
