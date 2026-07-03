import type { ProbeContext } from '../context.js';
import { authHeader, httpRequest, shapeOf } from '../http.js';
import type { ProbeResult, ProbeStatus } from '../types.js';

function nowIso(): string {
  return new Date().toISOString();
}

/**
 * AUTH-01 and AUTH-02 report on the single token acquisition index.ts already
 * performed at startup (ctx.tokens) rather than re-fetching — this avoids
 * spending two extra Spotify token requests just for display purposes.
 */
function probeAuth01(ctx: ProbeContext): ProbeResult {
  const http = ctx.tokens.ccHttp;
  const status: ProbeStatus = ctx.clientToken ? 'PASS' : 'FAIL_UNEXPECTED';

  return {
    id: 'AUTH-01',
    name: 'Client credentials token',
    method: 'POST',
    path: '/api/token (client_credentials)',
    status,
    httpStatus: http.httpStatus,
    latencyMs: http.latencyMs,
    responseShape: shapeOf(http.body),
    errorBody: http.ok ? null : http.body,
    notes: status === 'PASS' ? 'access_token present' : `Expected 200 + access_token, got ${http.httpStatus}`,
    timestamp: nowIso(),
  };
}

function probeAuth02(ctx: ProbeContext): ProbeResult {
  if (!ctx.config.refreshToken) {
    return {
      id: 'AUTH-02',
      name: 'PKCE token refresh',
      method: 'POST',
      path: '/api/token (refresh_token)',
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: 'No SPOTIFY_REFRESH_TOKEN set — run `npm run get-token` first.',
      timestamp: nowIso(),
    };
  }

  const http = ctx.tokens.refreshHttp;
  const status: ProbeStatus = ctx.userToken ? 'PASS' : 'FAIL_UNEXPECTED';

  return {
    id: 'AUTH-02',
    name: 'PKCE token refresh',
    method: 'POST',
    path: '/api/token (refresh_token)',
    status,
    httpStatus: http?.httpStatus ?? null,
    latencyMs: http?.latencyMs ?? 0,
    responseShape: shapeOf(http?.body),
    errorBody: http?.ok ? null : (http?.body ?? null),
    notes: status === 'PASS' ? 'new access_token issued' : `Expected 200 + access_token, got ${http?.httpStatus}`,
    timestamp: nowIso(),
  };
}

async function probeAuth03(
  ctx: ProbeContext,
): Promise<{ result: ProbeResult; profile: { id?: string; country?: string; product?: string } | null }> {
  if (!ctx.userToken) {
    return {
      result: {
        id: 'AUTH-03',
        name: 'Get current user profile',
        method: 'GET',
        path: '/me',
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: 'No user token available (AUTH-02 did not succeed).',
        timestamp: nowIso(),
      },
      profile: null,
    };
  }

  const http = await httpRequest('https://api.spotify.com/v1/me', { headers: authHeader(ctx.userToken) });
  const body = http.body as { id?: string; country?: string; product?: string } | null;
  const hasRequiredFields = Boolean(body?.id && body?.country && body?.product);
  const status: ProbeStatus = http.ok && hasRequiredFields ? 'PASS' : 'FAIL_UNEXPECTED';

  return {
    result: {
      id: 'AUTH-03',
      name: 'Get current user profile',
      method: 'GET',
      path: '/me',
      status,
      httpStatus: http.httpStatus,
      latencyMs: http.latencyMs,
      responseShape: shapeOf(http.body),
      errorBody: http.ok ? null : http.body,
      notes:
        status === 'PASS'
          ? `id/country/product present (country=${body?.country}, product=${body?.product})`
          : `Expected 200 + id/country/product, got ${http.httpStatus}`,
      timestamp: nowIso(),
    },
    profile: http.ok ? body : null,
  };
}

function probeAuth04(profile: { id?: string; country?: string; product?: string } | null): ProbeResult {
  if (!profile) {
    return {
      id: 'AUTH-04',
      name: 'Confirm user has Premium',
      method: '—',
      path: 'derived from AUTH-03',
      status: 'SKIP',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes: 'AUTH-03 did not return a profile.',
      timestamp: nowIso(),
    };
  }

  const isPremium = profile.product === 'premium';
  return {
    id: 'AUTH-04',
    name: 'Confirm user has Premium',
    method: '—',
    path: 'derived from AUTH-03',
    status: 'PASS',
    httpStatus: null,
    latencyMs: 0,
    responseShape: null,
    errorBody: null,
    notes: isPremium
      ? 'product=premium — Web Playback SDK would be available (not used by this MVP).'
      : `product=${profile.product ?? 'unknown'} — not Premium; irrelevant for this MVP (no playback).`,
    timestamp: nowIso(),
  };
}

export async function run(ctx: ProbeContext): Promise<ProbeResult[]> {
  const r1 = probeAuth01(ctx);
  const r2 = probeAuth02(ctx);
  const { result: r3, profile } = await probeAuth03(ctx);
  ctx.metrics.userProfile = profile;
  const r4 = probeAuth04(profile);

  return [r1, r2, r3, r4];
}
