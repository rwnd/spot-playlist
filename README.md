# VibeQueue

Companion app for Spotify: describe a vibe in natural language, get LLM-suggested tracks
validated against the Spotify catalog, and add the ones you like to an existing playlist.

This is a monorepo. The product web app will live under `apps/` — it is intentionally **not**
built yet. Per [RFC-001](probe/README.md), the first deliverable is a capability probe that
establishes ground truth on which Spotify Web API endpoints actually work for a net-new app
(registered after the Nov 2024 restrictions / Feb 2026 migration) before any product code is
written.

## Layout

```
/
├── probe/          RFC-001 — Spotify API capability probe (CLI, TypeScript, zero prod deps)
│   └── results/    Committed, dated probe-report JSON files (capability manifests)
└── apps/           (future) product apps — mobile-friendly web app comes first
```

## Quick start

Requires Node.js >= 20.12.

```bash
npm install

# One-time: configure credentials, then obtain a refresh token via PKCE login
cp probe/.env.probe.example probe/.env.probe   # fill in SPOTIFY_CLIENT_ID / SECRET
npm run get-token

# Run the full probe battery
npm run probe

# CI / no user auth available
npm run probe -- --headless
```

See [`probe/README.md`](probe/README.md) for full setup instructions, probe catalog, and
how to interpret `probe-report.json`.

## Go / no-go criteria (RFC-001 §9)

The probe exits non-zero if any MVP-blocker capability fails unexpectedly:

| # | Capability                  | Probes           |
|---|-----------------------------|------------------|
| 1 | Search catalog by text      | SRCH-01, SRCH-03 |
| 2 | Search by ISRC              | SRCH-04          |
| 3 | Read user's playlists       | PL-01            |
| 4 | Add tracks to a playlist    | PL-06            |

Everything else is degradable.
