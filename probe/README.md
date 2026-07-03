# RFC-001: Spotify API Capability Probe

A CLI script that runs a structured battery of API calls against a real Spotify app credential and produces a machine-readable `probe-report-YYYY-MM-DD.json`. This is Sprint 0 groundwork — run it before writing any product code to confirm the exact Spotify API surface available to a new app registered after the November 2024 and February 2026 API changes.

## What it tests

| Category | Probes | Purpose |
|---|---|---|
| Auth | AUTH-01–04 | Client Credentials + PKCE refresh, user profile, premium status |
| Search | SRCH-01–08 | Track/artist/album search, result cap, pagination, ISRC lookup, preview URL coverage |
| Tracks | TRK-01–04 | Track metadata, audio features (expect fail), audio analysis (expect fail), `available_markets` field |
| Artists | ART-01–04 | Artist details, top tracks (expect fail), related artists (expect fail), artist albums |
| Recommendations | REC-01 | Recommendations endpoint (expect fail — removed Nov 2024) |
| Playlists | PL-01–11 | Read user playlists, create playlist, add/remove/reorder items, old vs new path comparison |
| Library | LIB-01–03 | Saved tracks, new unified contains endpoint, old contains endpoint (expect fail) |
| Browse | BRW-01–02 | New releases (expect fail), featured playlists (expect fail) |

## Prerequisites

- Node.js 20+
- A Spotify app registered at [developer.spotify.com](https://developer.spotify.com/dashboard)
  - Add `http://localhost:8888/callback` to your app's Redirect URIs

## Setup

```bash
cd probe
npm install

# Create your credentials file
cp .env.probe.example .env.probe
# Edit .env.probe and fill in SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET
```

## Obtaining a Refresh Token (one-time)

The user-scoped probes (playlists, library, user profile) require an OAuth token. Run the interactive login helper once to get a refresh token:

```bash
npm run get-token
```

This starts a local server on port 8888, prints an authorization URL, opens it in your browser (or you can open it manually), and waits for the Spotify callback. After you authorize, it writes `SPOTIFY_REFRESH_TOKEN` to `.env.probe` automatically.

The refresh token does not expire unless revoked. Subsequent probe runs reuse it via the token refresh endpoint.

## Running the probe

```bash
# Full probe (requires SPOTIFY_REFRESH_TOKEN for user-scoped tests)
npm run probe

# Headless — skips user-scoped probes (suitable for CI)
npm run probe -- --headless

# Single category
npm run probe -- --only=playlists
npm run probe -- --only=search
npm run probe -- --only=tracks
npm run probe -- --only=artists
npm run probe -- --only=recommendations
npm run probe -- --only=library
npm run probe -- --only=browse
npm run probe -- --only=auth

# Skip specific categories
npm run probe -- --skip=auth
npm run probe -- --skip=auth,recommendations
```

## Output

**Stdout** — human-readable progress with pass/fail indicators and notes for each probe:

```
[VibeQueue API Probe] 2026-07-03T09:00:00.000Z
Spotify App: AbCd1234...

── AUTH ─────────────────────────────────────────────────
✓ AUTH-01  Client credentials token                        [200]  42ms
✓ AUTH-02  PKCE token refresh                              [200]  89ms
✓ AUTH-03  Get current user profile                        [200]  67ms
  → id: youruser, country: US, product: premium
✓ AUTH-04  Confirm user has Premium
  → product === "premium" — playback SDK available

── SEARCH ───────────────────────────────────────────────
✓ SRCH-01  Basic track search                              [200]  134ms
  → Returned 10 tracks
⚠ SRCH-02  Search result cap (limit=50)                   [200]  98ms
  → limit=50 → actual=10 (CAP CONFIRMED: ≤10)
...

── SUMMARY ──────────────────────────────────────────────
Total probes:      32
PASS:              22
FAIL_EXPECTED:      8  (confirmed deprecated endpoints)
FAIL_UNEXPECTED:    0  ← MVP is unblocked
...

✓  MVP blockers: none

Report written to: results/probe-report-2026-07-03.json
```

**`results/probe-report-YYYY-MM-DD.json`** — machine-readable `CapabilityReport` object. Commit this file after each run. All subsequent developers, AI assistants, and CI steps consult it instead of guessing about the API surface.

Key fields:
- `mvpBlockers` — if non-empty, stop and investigate before any product code
- `previewUrlCoverage` — ratio of tracks with non-null `preview_url` (0–1)
- `searchResultCap` — actual max results observed with `limit=50`
- `endpointsWorking` — probe IDs that passed
- `endpointsUnexpected` — probe IDs with surprising results (unexpected pass or fail)

## MVP blocker criteria

These four capabilities must all show `PASS` before starting the product build:

| Capability | Probe IDs |
|---|---|
| Search catalog by text | SRCH-01, SRCH-03 |
| Search by ISRC | SRCH-04 |
| Read user's playlists | PL-01 |
| Add tracks to playlist | PL-06 |

## Test playlist

On first run with `TEST_PLAYLIST_ID` unset, the script creates a playlist named `[VibeQueue Probe — DO NOT DELETE]` in your Spotify account and saves its ID to `.env.probe`. All write operations target this playlist. PL-08 (remove items) runs at the end of every run to clean up — the playlist remains but ends up empty.

## File structure

```
probe/
  src/
    index.ts              # Entry point and orchestrator
    auth.ts               # Token management (client credentials + PKCE refresh)
    http.ts               # Shared HTTP helpers, rate-limit handling
    reporter.ts           # Result collection, JSON output, summary printing
    types.ts              # ProbeResult, ProbeStatus, CapabilityReport types
    get-token.ts          # One-time PKCE interactive login helper
    probes/
      auth.ts             # AUTH-01 through AUTH-04
      search.ts           # SRCH-01 through SRCH-08
      tracks.ts           # TRK-01 through TRK-04
      artists.ts          # ART-01 through ART-04
      recommendations.ts  # REC-01
      playlists.ts        # PL-01 through PL-11
      library.ts          # LIB-01 through LIB-03
      browse.ts           # BRW-01 through BRW-02
  results/
    probe-report-YYYY-MM-DD.json   # Committed after each run
  .env.probe              # Git-ignored credentials
  .env.probe.example      # Template — safe to commit
  package.json
  tsconfig.json
  README.md
```

## Rate limiting

The script inserts a 200ms delay between probe calls (~5 req/sec), which is conservative and safe for a one-time probe. If a 429 is received, the script waits `Retry-After` seconds (or 10s default), retries once, and marks the probe `RATE_LIMITED` if it fails again.
