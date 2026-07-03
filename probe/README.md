# Spotify API Capability Probe (RFC-001)

Ground truth before product code. This CLI runs a structured battery of Spotify Web API
calls against a real app credential (registered post-Nov-2024, post-Feb-2026 migration),
logs exactly what succeeds and what fails, and writes a machine-readable
`probe-report.json` that the rest of the codebase treats as the capability manifest.

Zero production dependencies — raw `fetch` against the API, so no SDK abstraction hides
what actually comes back. TypeScript is run directly via `tsx` (dev dependency only).

## Setup

### 1. Register a Spotify app

Create an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard).
In its settings, add this redirect URI (needed only for the one-time token step):

```
http://127.0.0.1:8899/callback
```

### 2. Configure credentials

```bash
# from the repo root
npm install
cp probe/.env.probe.example probe/.env.probe
```

Fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in `probe/.env.probe`.
Real environment variables (e.g. CI secrets) take precedence over the file.

### 3. Obtain a refresh token (one-time, needs a browser)

The user-auth probes (playlists, library, profile — "Flow B") need a refresh token:

```bash
npm run get-token
```

Open the printed URL, log in with the Spotify account you want to probe with, approve the
scopes. The refresh token is written back into `.env.probe` automatically. Refresh tokens
don't expire unless revoked — this is a one-time step.

Requested scopes (RFC-001 §4): `playlist-read-private`, `playlist-read-collaborative`,
`playlist-modify-public`, `playlist-modify-private`, `user-read-private`,
`user-read-email`, `user-library-read`.

## Running

```bash
# Full battery (37 probes)
npm run probe

# CI / no user auth — skips all Flow B probes
npm run probe -- --headless

# Single category
npm run probe -- --only=playlists

# Skip categories (tokens are still acquired silently if auth is skipped)
npm run probe -- --skip=auth

# Categories: auth, search, tracks, artists, recommendations, playlists, library, browse
```

Exit code is `0` when no MVP-blocker capability failed, `1` when one did (RFC-001 §9),
`2` on configuration/crash errors. Note a `--headless` run skips two of the four blocker
probes (PL-01, PL-06) — skips don't fail the exit code, but only a full run can
green-light the MVP.

## What gets probed

37 probes across 8 categories. Highlights:

- **Expected-dead endpoints** (Recommendations, Audio Features/Analysis, Related Artists,
  Featured Playlists, artist top-tracks, browse) are probed anyway and must fail — an
  unexpected *pass* is flagged `PASS_UNEXPECTED` and documented.
- **Feb 2026 path rename** (`/playlists/{id}/tracks` → `/playlists/{id}/items`) is probed
  from both sides: new path expected to work, old path documented (dead, redirect, or
  still live).
- **Search cap**: `limit=50` is requested and the actual number of returned items recorded
  as `searchResultCap` in the report.
- **Preview URL coverage**: percentage of search results carrying a non-null `preview_url`,
  recorded as `previewUrlCoverage` (if < 0.5 the 30s-preview UX needs a fallback).

### MVP blocker probes (RFC-001 §9)

| Capability | Probes |
|---|---|
| Search catalog by text | SRCH-01, SRCH-03 |
| Search by ISRC | SRCH-04 |
| Read user's playlists | PL-01 |
| Add tracks to a playlist | PL-06 |

## Playlist write safety

All write probes target a dedicated test playlist named
`[VibeQueue Probe — DO NOT DELETE]`. On first run the probe creates it (private) and
persists its ID to `.env.probe` as `TEST_PLAYLIST_ID`; subsequent runs reuse it. Every
track added during a run is removed at the end (PL-08, with an old-path fallback if the
new DELETE path is dead). No other playlist is ever touched.

## Output

- `probe/probe-report.json` — working copy (gitignored)
- `probe/results/probe-report-YYYY-MM-DD.json` — dated copy, **commit this** (RFC-001 §11)

Report fields downstream code cares about:

| Field | Use |
|---|---|
| `mvpBlockers` | non-empty ⇒ stop, investigate before any product work |
| `endpointsWorking` | product code may only rely on endpoints in this list |
| `searchResultCap` | drives pagination strategy product-wide |
| `previewUrlCoverage` | < 0.5 ⇒ preview feature needs fallback UX |
| `probes[].responseShape` | top-level key/type map of each successful response |
| `probes[].errorBody` | exact error payloads of dead endpoints (403 `PERMISSION_MISSING` vs 404 vs 401 are different remedies) |

## Rate limiting

200 ms between probes (~5 req/s). On a 429 the probe waits `Retry-After` (default 10 s)
and retries once; a second 429 is recorded on the probe result.

## File map

```
probe/
  index.ts          entry point / orchestrator (flag parsing, suite sequencing, exit code)
  auth.ts           token acquisition (client credentials + PKCE refresh)
  config.ts         .env.probe loading (built-in parser, no dotenv) + write-back
  http.ts           raw fetch wrapper, 429 retry, response-shape capture
  runner.ts         probe execution, expectation → status classification, stdout format
  reporter.ts       CapabilityReport assembly, JSON output, summary, blocker check
  types.ts          ProbeResult / ProbeStatus / CapabilityReport
  get-token.ts      one-time interactive PKCE login server
  probes/           one module per category (auth, search, tracks, artists,
                    recommendations, playlists, library, browse)
  results/          committed, dated capability reports
```
