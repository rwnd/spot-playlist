import { getClientCredentialsToken, refreshUserToken } from "../auth.js";
import { ProbeConfig, ProbeResult } from "../types.js";
import { buildProbeResult, callSpotify, spotifyUrl } from "../utils.js";

interface RunAuthProbeParams {
  config: ProbeConfig;
  enablePkce: boolean;
}

export interface AuthProbeOutput {
  results: ProbeResult[];
  appToken: string | null;
  userToken: string | null;
  userProfile: Record<string, unknown> | null;
}

export async function runAuthProbes({
  config,
  enablePkce,
}: RunAuthProbeParams): Promise<AuthProbeOutput> {
  const results: ProbeResult[] = [];
  let appToken: string | null = null;
  let userToken: string | null = null;
  let userProfile: Record<string, unknown> | null = null;

  {
    const startTime = Date.now();
    try {
      appToken = await getClientCredentialsToken(config);
      results.push(
        buildProbeResult({
          id: "AUTH-01",
          name: "Client credentials token",
          method: "POST",
          path: "/api/token",
          startTime,
          response: new Response(null, { status: 200 }),
          body: { access_token: "present" },
          status: "PASS",
          notes: "Access token acquired",
        }),
      );
    } catch (error) {
      results.push(
        buildProbeResult({
          id: "AUTH-01",
          name: "Client credentials token",
          method: "POST",
          path: "/api/token",
          startTime,
          response: null,
          body: null,
          status: "FAIL_UNEXPECTED",
          notes: `Client credentials failed: ${String(error)}`,
        }),
      );
    }
  }

  {
    const startTime = Date.now();
    if (!enablePkce) {
      results.push(
        buildProbeResult({
          id: "AUTH-02",
          name: "PKCE token refresh",
          method: "POST",
          path: "/api/token",
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "Headless mode enabled",
        }),
      );
    } else if (!config.spotifyRefreshToken) {
      results.push(
        buildProbeResult({
          id: "AUTH-02",
          name: "PKCE token refresh",
          method: "POST",
          path: "/api/token",
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "SPOTIFY_REFRESH_TOKEN not configured",
        }),
      );
    } else {
      try {
        const refreshed = await refreshUserToken(config);
        userToken = refreshed.accessToken;
        results.push(
          buildProbeResult({
            id: "AUTH-02",
            name: "PKCE token refresh",
            method: "POST",
            path: "/api/token",
            startTime,
            response: new Response(null, { status: 200 }),
            body: { access_token: "present" },
            status: "PASS",
            notes: "Access token refreshed",
          }),
        );
      } catch (error) {
        results.push(
          buildProbeResult({
            id: "AUTH-02",
            name: "PKCE token refresh",
            method: "POST",
            path: "/api/token",
            startTime,
            response: null,
            body: null,
            status: "FAIL_UNEXPECTED",
            notes: `Refresh failed: ${String(error)}`,
          }),
        );
      }
    }
  }

  {
    const startTime = Date.now();
    if (!userToken) {
      results.push(
        buildProbeResult({
          id: "AUTH-03",
          name: "Get current user profile",
          method: "GET",
          path: "/me",
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "User token unavailable",
        }),
      );
    } else {
      const { response, body, retriedAfterRateLimit } = await callSpotify(
        spotifyUrl("/me"),
        userToken,
      );
      const asObject =
        body && typeof body === "object" && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : null;
      const hasFields =
        Boolean(asObject?.id) && Boolean(asObject?.country) && Boolean(asObject?.product);
      userProfile = asObject;
      results.push(
        buildProbeResult({
          id: "AUTH-03",
          name: "Get current user profile",
          method: "GET",
          path: "/me",
          startTime,
          response,
          body,
          status: retriedAfterRateLimit && response.status === 429
            ? "RATE_LIMITED"
            : response.ok && hasFields
              ? "PASS"
              : "FAIL_UNEXPECTED",
          notes:
            response.ok && hasFields
              ? `product=${String(asObject?.product)}, country=${String(asObject?.country)}`
              : `Expected id/country/product fields, got ${response.status}`,
        }),
      );
    }
  }

  {
    const startTime = Date.now();
    const product = userProfile?.product;
    if (!product) {
      results.push(
        buildProbeResult({
          id: "AUTH-04",
          name: "Confirm user premium",
          method: "DERIVED",
          path: "AUTH-03",
          startTime,
          response: null,
          body: null,
          status: "SKIP",
          notes: "AUTH-03 did not provide product",
        }),
      );
    } else {
      const premium = product === "premium";
      results.push(
        buildProbeResult({
          id: "AUTH-04",
          name: "Confirm user premium",
          method: "DERIVED",
          path: "AUTH-03",
          startTime,
          response: new Response(null, { status: premium ? 200 : 409 }),
          body: { product },
          status: premium ? "PASS" : "FAIL_UNEXPECTED",
          notes: premium ? "Premium confirmed" : `Product is ${String(product)}`,
        }),
      );
    }
  }

  return { results, appToken, userToken, userProfile };
}
