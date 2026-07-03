# Spotify API Capability Probe

This package implements RFC-001 for VibeQueue. It validates which Spotify Web API
endpoints are available to a new app by running raw HTTP requests and writing a
capability report.

## Setup

```bash
npm install
cp probe/.env.probe.example probe/.env.probe
```

Fill in:

```bash
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
```

The probe looks for `.env.probe` in `probe/` first, then the repository root.

## Getting a refresh token

Playlist and library probes require a user token. Register this redirect URI in
your Spotify app:

```text
http://127.0.0.1:4879/callback
```

Then run:

```bash
npm run get-token --workspace @vibequeue/probe
```

Open the printed URL, approve the scopes, and the helper writes
`SPOTIFY_REFRESH_TOKEN` to `.env.probe`.

Required scopes:

```text
playlist-read-private
playlist-read-collaborative
playlist-modify-public
playlist-modify-private
user-read-private
user-read-email
user-library-read
```

## Running probes

```bash
# Full probe run
npm run probe

# CI/headless: skips user probes if no refresh token exists
npm run probe:headless

# Single category
npm run probe --workspace @vibequeue/probe -- --only=playlists

# Skip a category
npm run probe --workspace @vibequeue/probe -- --skip=auth
```

Categories are:

- `auth`
- `search`
- `tracks`
- `artists`
- `recommendations`
- `playlists`
- `library`
- `browse`

## Reports

Each run writes:

- `probe/probe-report.json` - latest report
- `probe/results/probe-report-YYYY-MM-DD.json` - dated report

Reports include:

- endpoint status per RFC probe ID
- raw HTTP status and error bodies for failures
- response shape summaries for successful calls
- preview URL coverage ratio
- observed search result cap
- MVP blocker list

The MVP is blocked if any of these probes fail unexpectedly:

- `SRCH-01` - basic catalog search
- `SRCH-03` - search pagination
- `SRCH-04` - ISRC search
- `PL-01` - read user playlists
- `PL-06` - add items to an existing playlist

## Test playlist behavior

If `TEST_PLAYLIST_ID` is missing, the playlist probe creates a private playlist
named `[VibeQueue Probe - DO NOT DELETE]` and writes the ID to `.env.probe`.
Subsequent runs reuse that playlist. Probe track additions are removed at the end
of each run.

## Environment variables

```bash
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
SPOTIFY_REFRESH_TOKEN=
TEST_PLAYLIST_ID=
PROBE_TRACK_ID=4u7EnebtmKWzUH433cf5Qv
PROBE_TRACK_ISRC=GBUM71029604
PROBE_ARTIST_ID=1dfeR4HaWDbWqFHLkxsg1d
PROBE_PUBLIC_PLAYLIST_ID=37i9dQZF1DXcBWIGoYBM5M
```
