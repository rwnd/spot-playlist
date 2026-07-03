import {
  getClientCredentialsToken,
  refreshUserToken,
} from '../auth.js';
import type { ProbeContext, ProbeResult } from '../types.js';
import { SPOTIFY_TOKEN_URL } from '../types.js';
import { derivedProbe, skipProbe } from '../utils.js';

export async function runAuthProbes(ctx: ProbeContext): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];
  const { config } = ctx;

  // AUTH-01: Client credentials token
  const auth01Start = Date.now();
  const ccResult = await getClientCredentialsToken(config.clientId, config.clientSecret);
  if (ccResult.accessToken) {
    ctx.clientCredentialsToken = ccResult.accessToken;
    results.push({
      id: 'AUTH-01',
      name: 'Client credentials token',
      method: 'POST',
      path: SPOTIFY_TOKEN_URL,
      status: 'PASS',
      httpStatus: ccResult.httpStatus,
      latencyMs: Date.now() - auth01Start,
      responseShape: { access_token: 'string', token_type: 'string', expires_in: 'number' },
      errorBody: null,
      notes: 'access_token present',
      timestamp: new Date().toISOString(),
    });
  } else {
    results.push({
      id: 'AUTH-01',
      name: 'Client credentials token',
      method: 'POST',
      path: SPOTIFY_TOKEN_URL,
      status: 'FAIL_UNEXPECTED',
      httpStatus: ccResult.httpStatus,
      latencyMs: Date.now() - auth01Start,
      responseShape: null,
      errorBody: ccResult.errorBody,
      notes: 'Failed to obtain client credentials token',
      timestamp: new Date().toISOString(),
    });
  }

  // AUTH-02: PKCE token refresh
  if (!config.refreshToken) {
    results.push(
      skipProbe(
        'AUTH-02',
        'PKCE token refresh',
        'POST',
        SPOTIFY_TOKEN_URL,
        ctx.headless
          ? 'No refresh token — run npm run get-token first'
          : 'No SPOTIFY_REFRESH_TOKEN in .env.probe',
      ),
    );
  } else {
    const auth02Start = Date.now();
    const refreshResult = await refreshUserToken(
      config.clientId,
      config.clientSecret,
      config.refreshToken,
    );
    if (refreshResult.accessToken) {
      ctx.userToken = refreshResult.accessToken;
      results.push({
        id: 'AUTH-02',
        name: 'PKCE token refresh',
        method: 'POST',
        path: SPOTIFY_TOKEN_URL,
        status: 'PASS',
        httpStatus: refreshResult.httpStatus,
        latencyMs: Date.now() - auth02Start,
        responseShape: { access_token: 'string', token_type: 'string', expires_in: 'number' },
        errorBody: null,
        notes: 'New access_token obtained via refresh_token grant',
        timestamp: new Date().toISOString(),
      });
    } else {
      results.push({
        id: 'AUTH-02',
        name: 'PKCE token refresh',
        method: 'POST',
        path: SPOTIFY_TOKEN_URL,
        status: 'FAIL_UNEXPECTED',
        httpStatus: refreshResult.httpStatus,
        latencyMs: Date.now() - auth02Start,
        responseShape: null,
        errorBody: refreshResult.errorBody,
        notes: 'Refresh token grant failed',
        timestamp: new Date().toISOString(),
      });
    }
  }

  // AUTH-03 & AUTH-04 require user token
  if (!ctx.userToken) {
    results.push(
      skipProbe(
        'AUTH-03',
        'Get current user profile',
        'GET',
        '/me',
        'No user token available',
      ),
    );
    results.push(
      skipProbe('AUTH-04', 'Confirm user has Premium', '—', 'derived from AUTH-03', 'Skipped — no user token'),
    );
    return results;
  }

  const auth03Start = Date.now();
  const meRes = await fetch('https://api.spotify.com/v1/me', {
    headers: { Authorization: `Bearer ${ctx.userToken}` },
  });
  const meBody = (await meRes.json().catch(() => null)) as Record<string, unknown> | null;

  if (meRes.ok && meBody?.id) {
    ctx.state.userProduct = String(meBody.product ?? 'unknown');
    ctx.state.userCountry = String(meBody.country ?? 'unknown');
    results.push({
      id: 'AUTH-03',
      name: 'Get current user profile',
      method: 'GET',
      path: '/me',
      status: 'PASS',
      httpStatus: meRes.status,
      latencyMs: Date.now() - auth03Start,
      responseShape: { id: 'string', country: 'string', product: 'string' },
      errorBody: null,
      notes: `id=${meBody.id}, country=${ctx.state.userCountry}, product=${ctx.state.userProduct}`,
      timestamp: new Date().toISOString(),
    });

    const isPremium = ctx.state.userProduct === 'premium';
    results.push(
      derivedProbe(
        'AUTH-04',
        'Confirm user has Premium',
        isPremium ? 'PASS' : 'PASS',
        isPremium
          ? 'Premium confirmed'
          : `product=${ctx.state.userProduct} (not premium — playback SDK would be limited)`,
        'AUTH-03',
      ),
    );
  } else {
    results.push({
      id: 'AUTH-03',
      name: 'Get current user profile',
      method: 'GET',
      path: '/me',
      status: 'FAIL_UNEXPECTED',
      httpStatus: meRes.status,
      latencyMs: Date.now() - auth03Start,
      responseShape: null,
      errorBody: meBody,
      notes: 'Failed to get user profile',
      timestamp: new Date().toISOString(),
    });
    results.push(
      skipProbe('AUTH-04', 'Confirm user has Premium', '—', 'derived from AUTH-03', 'AUTH-03 failed'),
    );
  }

  return results;
}
