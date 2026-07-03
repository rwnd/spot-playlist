import { ProbeResult } from "../types.js";
import {
  buildProbeResult,
  callSpotify,
  expectedFailureStatus,
  spotifyUrl,
} from "../utils.js";

export async function runBrowseProbes(appToken: string | null): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  if (!appToken) {
    return [
      buildProbeResult({
        id: "BRW-01",
        name: "New releases (expected fail)",
        method: "GET",
        path: "/browse/new-releases",
        startTime: Date.now(),
        response: null,
        body: null,
        status: "SKIP",
        notes: "Client credentials token unavailable",
      }),
      buildProbeResult({
        id: "BRW-02",
        name: "Featured playlists (expected fail)",
        method: "GET",
        path: "/browse/featured-playlists",
        startTime: Date.now(),
        response: null,
        body: null,
        status: "SKIP",
        notes: "Client credentials token unavailable",
      }),
    ];
  }

  {
    const startTime = Date.now();
    const path = "/browse/new-releases";
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), appToken);
    const status = expectedFailureStatus(response.status, [404, 403]);
    results.push(
      buildProbeResult({
        id: "BRW-01",
        name: "New releases (expected fail)",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: `Expected deprecation failure; got ${response.status}`,
      }),
    );
  }

  {
    const startTime = Date.now();
    const path = "/browse/featured-playlists";
    const { response, body, retriedAfterRateLimit } = await callSpotify(spotifyUrl(path), appToken);
    const status = expectedFailureStatus(response.status, [403, 404]);
    results.push(
      buildProbeResult({
        id: "BRW-02",
        name: "Featured playlists (expected fail)",
        method: "GET",
        path,
        startTime,
        response,
        body,
        status: retriedAfterRateLimit && response.status === 429 ? "RATE_LIMITED" : status,
        notes: `Expected removal behavior; got ${response.status}`,
      }),
    );
  }

  return results;
}
