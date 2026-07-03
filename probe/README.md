# RFC-001: Spotify API Capability Probe

Pre-MVP validation script that probes the Spotify Web API with a real app credential and produces a machine-readable capability report.

## Why this exists

Spotify's API surface changed significantly in November 2024 and February 2026. Documentation is stale. This probe gives ground truth on which endpoints work for **your** app before building the product.

## Prerequisites

- **Node.js 20+**
- A Spotify Developer app ([dashboard](https://developer.spotify.com/dashboard))
- Redirect URI `http://127.0.0.1:8888/callback` added to your app settings (for PKCE token setup)

## Setup

```bash
# From repo root
npm install

# Configure credentials
cp probe/.env.probe.example probe/.env.probe
# Edit probe/.env.probe — set SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET
```

## First run: obtain a refresh token

User-authenticated probes (playlists, library) need a refresh token from a one-time browser login:

```bash
npm run get-token --workspace=probe
```

1. Browser opens to Spotify authorize page
2. Log in and approve the requested scopes
3. Copy the printed `SPOTIFY_REFRESH_TOKEN` into `probe/.env.probe`

## Run the probe

```bash
# Full probe (client credentials + user auth)
npm run probe

# CI / no user token — skips playlist & library probes
npm run probe -- --headless

# Single category
npm run probe -- --only=playlists

# Skip auth probes on re-runs
npm run probe -- --skip=auth
```

## Output

- **stdout** — human-readable progress with pass/fail per probe
- **`probe/results/probe-report-YYYY-MM-DD.json`** — dated machine-readable report
- **`probe-report.json`** — latest report at repo root

### MVP blockers

These four capabilities must pass before product work starts:

| Probe | Capability |
|-------|------------|
| SRCH-01, SRCH-03 | Catalog search by text + pagination |
| SRCH-04 | Search by ISRC |
| PL-01 | Read user's playlists |
| PL-06 | Add tracks to playlist |

If `mvpBlockers` is non-empty in the report, stop and investigate.

## Probe categories

| Category | Probes | Auth required |
|----------|--------|---------------|
| Auth | AUTH-01–04 | Client creds + PKCE |
| Search | SRCH-01–08 | Client credentials |
| Tracks | TRK-01–04 | Client credentials |
| Artists | ART-01–04 | Client credentials |
| Recommendations | REC-01 | Client credentials |
| Playlists | PL-01–11 | User (PKCE) |
| Library | LIB-01–03 | User (PKCE) |
| Browse | BRW-01–02 | Client credentials |

## Test playlist

On first run with user auth, the probe creates a private playlist named `[VibeQueue Probe — DO NOT DELETE]` and saves its ID to `.env.probe` as `TEST_PLAYLIST_ID`. Write probes add tracks then remove them (PL-08 cleanup) — the playlist stays empty.

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `SPOTIFY_CLIENT_ID` | Yes | App client ID |
| `SPOTIFY_CLIENT_SECRET` | Yes | App client secret |
| `SPOTIFY_REFRESH_TOKEN` | For user probes | From `get-token` script |
| `TEST_PLAYLIST_ID` | Auto | Created on first playlist probe run |
| `PROBE_TRACK_ID` | No | Default: Bohemian Rhapsody |
| `PROBE_TRACK_ISRC` | No | Default: GBUM71029604 |
| `PROBE_ARTIST_ID` | No | Default: Queen |
| `PROBE_PUBLIC_PLAYLIST_ID` | No | Default: Today's Top Hits |

## Architecture

```
probe/
  index.ts              # CLI orchestrator
  auth.ts               # Token management
  get-token.ts          # One-time PKCE login
  utils.ts              # Shared fetch/delay helpers
  reporter.ts           # Report generation
  types.ts              # ProbeResult, CapabilityReport
  probes/               # One module per RFC section
  results/              # Dated probe reports (commit after real run)
```

Zero production dependencies — raw `fetch` only, plus `dotenv` for env loading.
