# VibeQueue

VibeQueue is a Spotify companion app monorepo. The product MVP will live here later as
a mobile-friendly web app, but the first package is an API capability probe that
validates the Spotify Web API surface before product code depends on it.

## Packages

- `probe` - RFC-001 Spotify API Capability Probe. Runs raw Spotify Web API calls,
  records pass/fail/skip status, and writes a machine-readable capability report.

## Requirements

- Node.js 20+
- npm 10+

## Quick start

```bash
npm install
cp probe/.env.probe.example probe/.env.probe
npm run probe:headless
```

Headless mode skips user-authenticated playlist/library probes unless a
`SPOTIFY_REFRESH_TOKEN` is already present. See `probe/README.md` for full setup.
