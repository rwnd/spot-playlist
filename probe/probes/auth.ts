import type { ProbeContext, ProbeResult, ProbeSuite } from '../types.js';
import { getClientCredentialsToken, refreshUserToken, type TokenOutcome } from '../auth.js';
import { shapeOf, sleep, INTER_PROBE_DELAY_MS } from '../http.js';
import { runProbe } from '../runner.js';

function tokenProbeResult(id: string, name: string, outcome: TokenOutcome): ProbeResult {
  const ok = outcome.token !== null;
  return {
    id,
    name,
    method: 'POST',
    path: 'https://accounts.spotify.com/api/token',
    status: ok ? 'PASS' : 'FAIL_UNEXPECTED',
    httpStatus: outcome.httpStatus,
    latencyMs: outcome.latencyMs,
    responseShape: ok ? shapeOf(outcome.body) : null,
    errorBody: ok ? null : (outcome.body ?? outcome.error),
    notes: ok ? 'access_token present' : (outcome.error ?? `HTTP ${outcome.httpStatus}`),
    timestamp: new Date().toISOString(),
  };
}

/**
 * AUTH-01..04. Also responsible for acquiring the tokens the rest of the
 * suites use (they are stashed on the shared context).
 */
export const authSuite: ProbeSuite = {
  category: 'auth',
  title: 'Auth',
  async run(ctx: ProbeContext): Promise<ProbeResult[]> {
    const results: ProbeResult[] = [];

    // AUTH-01 — Client Credentials (Flow A)
    const cc = await getClientCredentialsToken(ctx.cfg);
    ctx.appToken = cc.token;
    const r1 = tokenProbeResult('AUTH-01', 'Client credentials token', cc);
    results.push(r1);
    printManual(r1);
    await sleep(INTER_PROBE_DELAY_MS);

    // AUTH-02 — PKCE refresh (Flow B)
    if (ctx.headless || !ctx.cfg.refreshToken) {
      const r2: ProbeResult = {
        id: 'AUTH-02',
        name: 'PKCE token refresh',
        method: 'POST',
        path: 'https://accounts.spotify.com/api/token',
        status: 'SKIP',
        httpStatus: null,
        latencyMs: 0,
        responseShape: null,
        errorBody: null,
        notes: ctx.headless
          ? 'Skipped: --headless run'
          : 'Skipped: no SPOTIFY_REFRESH_TOKEN in .env.probe (run `npm run get-token` once)',
        timestamp: new Date().toISOString(),
      };
      results.push(r2);
      printManual(r2);
    } else {
      const refresh = await refreshUserToken(ctx.cfg);
      ctx.userToken = refresh.token;
      const r2 = tokenProbeResult('AUTH-02', 'PKCE token refresh', refresh);
      results.push(r2);
      printManual(r2);
      await sleep(INTER_PROBE_DELAY_MS);
    }

    // AUTH-03 — GET /me (user profile)
    let meBody: Record<string, unknown> | null = null;
    const r3 = await runProbe(
      {
        id: 'AUTH-03',
        name: 'Get current user profile',
        method: 'GET',
        path: '/me',
        expectation: 'pass',
        token: ctx.userToken,
        skipNote: 'Skipped: requires Flow B (user) auth',
        inspect: (o) => {
          const body = o.body as Record<string, unknown>;
          meBody = body;
          const missing = ['id', 'country', 'product'].filter((k) => !(k in body));
          if (missing.length > 0) {
            return { ok: false, notes: `Missing expected fields: ${missing.join(', ')}` };
          }
          ctx.artifacts.userId = String(body.id);
          ctx.artifacts.userProduct = String(body.product);
          return { ok: true, notes: `product: ${body.product}, country: ${body.country}` };
        },
      },
    );
    results.push(r3);

    // AUTH-04 — Premium check (derived from AUTH-03, no HTTP call)
    const product = meBody ? String((meBody as Record<string, unknown>).product) : null;
    const r4: ProbeResult = {
      id: 'AUTH-04',
      name: 'Confirm user has Premium',
      method: '—',
      path: 'derived from AUTH-03',
      status: product === null ? 'SKIP' : product === 'premium' ? 'PASS' : 'FAIL_EXPECTED',
      httpStatus: null,
      latencyMs: 0,
      responseShape: null,
      errorBody: null,
      notes:
        product === null
          ? 'Skipped: AUTH-03 did not run or failed'
          : product === 'premium'
            ? 'Premium confirmed'
            : `product is "${product}" — Web Playback SDK unavailable for this user. Not an MVP blocker (MVP does no playback).`,
      timestamp: new Date().toISOString(),
    };
    results.push(r4);
    printManual(r4);

    return results;
  },
};

function printManual(r: ProbeResult): void {
  const icon = r.status === 'PASS' ? '\u2713' : r.status === 'SKIP' ? '\u25CB' : '\u2717';
  const http = r.httpStatus !== null ? `[${r.httpStatus}]` : '[---]';
  console.log(`${icon} ${r.id.padEnd(8)} ${r.name.padEnd(38)} ${http.padStart(5)} ${`${r.latencyMs}ms`.padStart(7)}`);
  if (r.notes) console.log(`  \u2192 ${r.notes}`);
}
