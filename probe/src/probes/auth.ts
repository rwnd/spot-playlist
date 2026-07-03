import type { ProbeResult, ProbeConfig } from '../types.js';
import { shapeOf, delay, INTER_PROBE_DELAY_MS } from '../http.js';

const BASE = 'https://api.spotify.com/v1';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';

export async function runAuthProbes(
  config: ProbeConfig,
  clientId: string,
  clientSecret: string,
  refreshToken: string | null,
): Promise<{
  results: ProbeResult[];
  clientCredWorked: boolean;
  pkceWorked: boolean;
  clientCredToken: string | null;
  userToken: string | null;
}> {
  const results: ProbeResult[] = [];
  let clientCredWorked = false;
  let pkceWorked = false;
  let clientCredToken: string | null = null;
  let userToken: string | null = null;

  // AUTH-01: Client credentials token
  {
    const start = Date.now();
    const id = 'AUTH-01';
    try {
      const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${credentials}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ grant_type: 'client_credentials' }),
      });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      if (res.ok && typeof body['access_token'] === 'string') {
        clientCredToken = body['access_token'] as string;
        clientCredWorked = true;
        results.push({
          id,
          name: 'Client credentials token',
          method: 'POST',
          path: TOKEN_URL,
          status: 'PASS',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: shapeOf(body),
          errorBody: null,
          notes: 'access_token present',
          timestamp: new Date().toISOString(),
        });
      } else {
        results.push({
          id,
          name: 'Client credentials token',
          method: 'POST',
          path: TOKEN_URL,
          status: 'FAIL_UNEXPECTED',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: body,
          notes: `Expected 200 + access_token, got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      results.push({
        id,
        name: 'Client credentials token',
        method: 'POST',
        path: TOKEN_URL,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
  }
  await delay(INTER_PROBE_DELAY_MS);

  // AUTH-02: PKCE token refresh
  if (!refreshToken || config.headless) {
    results.push({
      id: 'AUTH-02',
      name: 'PKCE token refresh',
      method: 'POST',
      path: TOKEN_URL,
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: config.headless ? 'Skipped: --headless mode, no SPOTIFY_REFRESH_TOKEN provided' : 'No SPOTIFY_REFRESH_TOKEN in .env.probe',
      timestamp: new Date().toISOString(),
    });
  } else {
    const start = Date.now();
    try {
      const res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
          client_id: clientId,
        }),
      });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      if (res.ok && typeof body['access_token'] === 'string') {
        userToken = body['access_token'] as string;
        pkceWorked = true;
        results.push({
          id: 'AUTH-02',
          name: 'PKCE token refresh',
          method: 'POST',
          path: TOKEN_URL,
          status: 'PASS',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: shapeOf(body),
          errorBody: null,
          notes: 'access_token present, refresh token accepted',
          timestamp: new Date().toISOString(),
        });
      } else {
        results.push({
          id: 'AUTH-02',
          name: 'PKCE token refresh',
          method: 'POST',
          path: TOKEN_URL,
          status: 'FAIL_UNEXPECTED',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: null,
          errorBody: body,
          notes: `Expected 200 + access_token, got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      results.push({
        id: 'AUTH-02',
        name: 'PKCE token refresh',
        method: 'POST',
        path: TOKEN_URL,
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

  // AUTH-03: Get current user profile
  const effectiveUserToken = userToken ?? config.userToken;
  if (!effectiveUserToken) {
    results.push({
      id: 'AUTH-03',
      name: 'Get current user profile',
      method: 'GET',
      path: `${BASE}/me`,
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: 'Skipped: no user token available',
      timestamp: new Date().toISOString(),
    });
    results.push({
      id: 'AUTH-04',
      name: 'Confirm user has Premium',
      method: '',
      path: 'derived from AUTH-03',
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: 'Skipped: AUTH-03 was skipped',
      timestamp: new Date().toISOString(),
    });
  } else {
    const start = Date.now();
    try {
      const res = await fetch(`${BASE}/me`, {
        headers: { Authorization: `Bearer ${effectiveUserToken}` },
      });
      const body = (await res.json()) as Record<string, unknown>;
      const httpStatus = res.status;

      if (res.ok && body['id'] && body['country'] && body['product']) {
        const isPremium = body['product'] === 'premium';
        results.push({
          id: 'AUTH-03',
          name: 'Get current user profile',
          method: 'GET',
          path: `${BASE}/me`,
          status: 'PASS',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: shapeOf(body),
          errorBody: null,
          notes: `id: ${body['id']}, country: ${body['country']}, product: ${body['product']}`,
          timestamp: new Date().toISOString(),
        });
        results.push({
          id: 'AUTH-04',
          name: 'Confirm user has Premium',
          method: '',
          path: 'derived from AUTH-03',
          status: isPremium ? 'PASS' : 'FAIL_UNEXPECTED',
          httpStatus: null,
          latencyMs: 0,
          responseShape: null,
          errorBody: null,
          notes: isPremium
            ? 'product === "premium" — playback SDK available'
            : `product === "${body['product']}" — not premium, playback SDK unavailable`,
          timestamp: new Date().toISOString(),
        });
      } else {
        results.push({
          id: 'AUTH-03',
          name: 'Get current user profile',
          method: 'GET',
          path: `${BASE}/me`,
          status: 'FAIL_UNEXPECTED',
          httpStatus,
          latencyMs: Date.now() - start,
          responseShape: res.ok ? shapeOf(body) : null,
          errorBody: res.ok ? null : body,
          notes: `Expected 200 + id/country/product fields, got ${httpStatus}`,
          timestamp: new Date().toISOString(),
        });
        results.push({
          id: 'AUTH-04',
          name: 'Confirm user has Premium',
          method: '',
          path: 'derived from AUTH-03',
          status: 'SKIP',
          httpStatus: null,
          latencyMs: 0,
          responseShape: null,
          errorBody: null,
          notes: 'Skipped: AUTH-03 failed',
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      results.push({
        id: 'AUTH-03',
        name: 'Get current user profile',
        method: 'GET',
        path: `${BASE}/me`,
        status: 'FAIL_UNEXPECTED',
        httpStatus: null,
        latencyMs: Date.now() - start,
        responseShape: null,
        errorBody: String(err),
        notes: `Network error: ${String(err)}`,
        timestamp: new Date().toISOString(),
      });
      results.push({
        id: 'AUTH-04',
        name: 'Confirm user has Premium',
        method: '',
        path: 'derived from AUTH-03',
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: 'Skipped: AUTH-03 failed with network error',
        timestamp: new Date().toISOString(),
      });
    }
    await delay(INTER_PROBE_DELAY_MS);
  }

  return { results, clientCredWorked, pkceWorked, clientCredToken, userToken };
}
