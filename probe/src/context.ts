import type { AcquiredTokens } from './auth.js';
import type { ProbeConfig } from './config.js';
import type { ProbeMetrics } from './types.js';

/** Passed into every probes/*.ts run() function. */
export interface ProbeContext {
  config: ProbeConfig;
  /** Client Credentials token (Flow A) — used for all catalog-only probes. */
  clientToken: string | null;
  /** User access token (Flow B, from refresh token) — null if no refresh token / headless. */
  userToken: string | null;
  /** Raw results from the single startup token acquisition — AUTH-01/AUTH-02 report on these directly instead of re-fetching. */
  tokens: AcquiredTokens;
  /** Shared scratchpad for cross-probe derived metrics (preview coverage, search cap, profile). */
  metrics: ProbeMetrics;
}

export function skipReasonForMissingClientToken(): string {
  return 'No client credentials token available — check SPOTIFY_CLIENT_ID/SECRET.';
}

export function skipReasonForMissingUserToken(): string {
  return 'No user token available — run `npm run get-token` to obtain SPOTIFY_REFRESH_TOKEN, or omit --headless.';
}
