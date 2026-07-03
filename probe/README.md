# Spotify API Capability Probe (RFC-001)

A zero-framework, zero-abstraction CLI that hits the real Spotify Web API and records exactly what works, what's dead, and what the response shapes actually look like — so the rest of VibeQueue is built on ground truth instead of stale tutorials. Full spec: [`../docs/rfcs/RFC-001-spotify-api-capability-probe.md`](../docs/rfcs/RFC-001-spotify-api-capability-probe.md).

## What it does

Runs ~30 named probes (`AUTH-*`, `SRCH-*`, `TRK-*`, `ART-*`, `REC-*`, `PL-*`, `LIB-*`, `BRW-*`) against `api.spotify.com`, classifies each result against a predicted outcome (`PASS`, `FAIL_EXPECTED`, `FAIL_UNEXPECTED`, `PASS_UNEXPECTED`, `SKIP`), and writes a machine-readable `probe-report.json` capability manifest.

Four capabilities are hard MVP blockers (search by text, search by ISRC, read playlists, add tracks to a playlist) — see `mvpBlockers` in the report and RFC section 9.

## Setup

1. Create a Spotify app at the [developer dashboard](https://developer.spotify.com/dashboard).
2. From the repo root:
   ```bash
   npm install
   cp probe/.env.probe.example probe/.env.probe
   ```
3. Fill in `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` in `probe/.env.probe`. The other `PROBE_*` fixture IDs already have sane real-world defaults (Bohemian Rhapsody, Queen, Today's Top Hits) — override them only if you want different fixtures.

## Getting a refresh token (one-time, needed for Flow B)

Auth, search, track, artist, recommendation, and browse probes only need **Client Credentials** (Flow A) and work with just `SPOTIFY_CLIENT_ID`/`SPOTIFY_CLIENT_SECRET`.

Playlist, library, and profile probes need a logged-in user (Flow B — Authorization Code + PKCE). To get a refresh token once:

1. In your Spotify app dashboard settings, add `http://127.0.0.1:8888/callback` as a Redirect URI.
2. Run:
   ```bash
   npm run get-token --workspace=probe
   ```
3. Open the printed URL in a browser, approve access. The script's tiny local server catches the redirect, exchanges the code for tokens, and writes `SPOTIFY_REFRESH_TOKEN` into `probe/.env.probe` automatically.
4. Refresh tokens don't expire unless revoked — you only need to do this again if you revoke access or change scopes.

## Running

```bash
# Full run (all categories, including anything needing a user token)
npm run probe --workspace=probe

# Headless / CI — skips Flow B probes cleanly if no refresh token is present
npm run probe --workspace=probe -- --headless

# Just one category
npm run probe --workspace=probe -- --only=playlists

# Skip a category (e.g. you already validated auth and don't want to spend more requests)
npm run probe --workspace=probe -- --skip=auth
```

Valid categories for `--only`/`--skip`: `auth`, `search`, `tracks`, `artists`, `recommendations`, `playlists`, `library`, `browse`.

Requests are paced at ~5/sec (200ms between calls) with a single automatic retry on `429` honoring `Retry-After`, per RFC section 6.6.

## Output

- Human-readable progress streams to stdout as each probe runs, ending in a summary block (pass/fail counts, preview URL coverage, search cap, MVP blocker status).
- `probe/probe-report.json` — always the latest run (gitignored; local/CI scratch copy).
- `probe/results/probe-report-YYYY-MM-DD.json` — dated, **committed** snapshot per RFC acceptance criteria. Commit this file after a real run so the capability manifest has history.

The process exits with code `1` if any MVP blocker capability failed, `0` otherwise — safe to wire into CI as a gate.

## Playlist probe safety

`PL-02` reuses `TEST_PLAYLIST_ID` from `.env.probe` if present and still valid, otherwise creates a private playlist named `[VibeQueue Probe — DO NOT DELETE]` and persists its id. All write probes (`PL-06`–`PL-09`) only ever touch that dedicated playlist. `PL-08` always runs last and removes any tracks added during the run, so the playlist ends up empty again — it is never deleted, only emptied.

## Extending

Each `src/probes/*.ts` file exports a single `run(ctx: ProbeContext): Promise<ProbeResult[]>`. Most individual probes go through the shared `runProbe()` helper in `src/probeRunner.ts`, which takes a URL + an `expected: 'pass' | 'fail'` prediction and classifies the result automatically — see any of `src/probes/{tracks,artists,recommendations,browse}.ts` for the simplest examples. Probes needing multiple requests or cross-probe data (pagination diffing, preview URL ratios, playlist lifecycle) are written by hand — see `src/probes/{search,playlists}.ts`.
