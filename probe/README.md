# Spotify API Capability Probe (RFC-001)

This package probes Spotify Web API behavior for a newly registered app and writes a machine-readable capability report for the rest of the monorepo.

## What it tests

- Auth flows:
  - Client Credentials (`AUTH-01`)
  - Refresh token path for Authorization Code + PKCE (`AUTH-02`)
  - User profile (`AUTH-03`) and premium check (`AUTH-04`)
- Search behavior and 10-result cap (`SRCH-*`)
- Track/artist endpoints including expected deprecated failures
- Playlist read/write using `/playlists/{id}/items` paths
- User library endpoints including old/new contains routes
- Browse/recommendation endpoints expected to fail for new apps

## Setup

1. Copy env template:

```bash
cp .env.probe.example .env.probe
```

2. Fill in:

- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`

3. Obtain a refresh token once (interactive):

```bash
npm run get-token
```

Paste returned value into `.env.probe` as `SPOTIFY_REFRESH_TOKEN=...`.

## Run

```bash
npm install
npm run probe
```

Headless mode (skip user-auth probes when refresh token is unavailable):

```bash
npm run probe -- --headless
```

Run only one category:

```bash
npm run probe -- --only=playlists
```

Skip category:

```bash
npm run probe -- --skip=auth
```

## Output

Results are written to:

- `probe/results/probe-report-YYYY-MM-DD.json`

The report includes:

- passing/failing/unexpected probe IDs
- derived `searchResultCap`
- derived `previewUrlCoverage`
- `mvpBlockers` based on required MVP capabilities

## Notes

- Probe requests are run sequentially with a 200ms delay between probes.
- 429 responses are retried once using `Retry-After` (or 10s default).
- If `TEST_PLAYLIST_ID` is missing, the probe creates a dedicated test playlist and stores the ID in `.env.probe`.
- Playlist write probes clean up added tracks at the end of the run.
