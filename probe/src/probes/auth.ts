import { getClientCredentialsToken, refreshUserToken } from '../auth.js';
import { spotifyFetch } from '../http.js';
import { makeResult, skipResult, statusForExpectedSuccess } from '../result.js';
import type { ProbeContext, ProbeResult } from '../types.js';

interface MeResponse {
  id?: string;
  country?: string;
  product?: string;
  [key: string]: unknown;
}

export async function run(context: ProbeContext): Promise<ProbeResult[]> {
  const results: ProbeResult[] = [];

  const clientToken = await getClientCredentialsToken(context.config);
  context.clientToken = clientToken.body.access_token ?? null;
  results.push(
    makeResult({
      id: 'AUTH-01',
      section: 'AUTH',
      name: 'Client credentials token',
      method: 'POST',
      path: '/api/token',
      status: statusForExpectedSuccess(
        clientToken.httpStatus === 200,
        Boolean(clientToken.body.access_token),
        false,
      ),
      httpStatus: clientToken.httpStatus,
      latencyMs: clientToken.latencyMs,
      responseShape: clientToken.body.access_token ? { access_token: 'string', token_type: 'string', expires_in: 'number' } : null,
      errorBody: clientToken.body.access_token ? null : clientToken.body,
      notes: clientToken.body.access_token ? 'Client credentials access token received.' : clientToken.body.error_description,
    }),
  );

  if (context.options.headless && !context.config.refreshToken) {
    results.push(skipResult('AUTH-02', 'AUTH', 'PKCE token refresh', 'POST', '/api/token', 'Headless run without SPOTIFY_REFRESH_TOKEN.'));
    results.push(skipResult('AUTH-03', 'AUTH', 'Get current user profile', 'GET', '/me', 'User token unavailable.'));
    results.push(skipResult('AUTH-04', 'AUTH', 'Confirm user has Premium', 'DERIVED', 'AUTH-03', 'User profile unavailable.'));
    return results;
  }

  const userToken = await refreshUserToken(context.config);
  context.userToken = userToken.body.access_token ?? null;
  results.push(
    makeResult({
      id: 'AUTH-02',
      section: 'AUTH',
      name: 'PKCE token refresh',
      method: 'POST',
      path: '/api/token',
      status: statusForExpectedSuccess(userToken.httpStatus === 200, Boolean(userToken.body.access_token), false),
      httpStatus: userToken.httpStatus,
      latencyMs: userToken.latencyMs,
      responseShape: userToken.body.access_token ? { access_token: 'string', token_type: 'string', expires_in: 'number' } : null,
      errorBody: userToken.body.access_token ? null : userToken.body,
      notes: userToken.body.access_token ? 'User access token refreshed.' : userToken.body.error_description,
    }),
  );

  if (!context.userToken) {
    results.push(skipResult('AUTH-03', 'AUTH', 'Get current user profile', 'GET', '/me', 'User token refresh failed.'));
    results.push(skipResult('AUTH-04', 'AUTH', 'Confirm user has Premium', 'DERIVED', 'AUTH-03', 'User profile unavailable.'));
    return results;
  }

  const profile = await spotifyFetch<MeResponse>('/me', {
    method: 'GET',
    headers: { Authorization: `Bearer ${context.userToken}` },
  });
  const body = profile.body;
  const hasProfileFields = Boolean(body?.id && body.country && body.product);
  if (body?.id) {
    context.shared.currentUserId = body.id;
  }
  if (body?.country) {
    context.shared.currentUserCountry = body.country;
  }
  if (body?.product) {
    context.shared.currentUserProduct = body.product;
  }

  results.push(
    makeResult({
      id: 'AUTH-03',
      section: 'AUTH',
      name: 'Get current user profile',
      method: 'GET',
      path: '/me',
      status: statusForExpectedSuccess(profile.httpStatus === 200, hasProfileFields, profile.rateLimited),
      httpStatus: profile.httpStatus,
      latencyMs: profile.latencyMs,
      responseShape: profile.responseShape,
      errorBody: profile.httpStatus === 200 ? null : profile.body,
      notes: body ? `product=${body.product ?? 'unknown'}, country=${body.country ?? 'unknown'}` : '',
    }),
  );

  results.push(
    makeResult({
      id: 'AUTH-04',
      section: 'AUTH',
      name: 'Confirm user has Premium',
      method: 'DERIVED',
      path: 'AUTH-03',
      status: context.shared.currentUserProduct === 'premium' ? 'PASS' : 'FAIL_UNEXPECTED',
      notes: `Spotify product: ${context.shared.currentUserProduct ?? 'unknown'}`,
    }),
  );

  return results;
}
