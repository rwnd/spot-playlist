# VibeQueue

A Spotify companion app: describe a vibe in natural language, get song suggestions from Claude, validate them against the Spotify catalog, and add them to an existing playlist.

## Monorepo structure

```
/
├── probe/          # RFC-001: Spotify API capability probe (Sprint 0)
│   └── README.md   # Setup and usage instructions
└── README.md       # This file
```

Future packages (gated on RFC-001 results):
- `app/` — Mobile-friendly web app (React + Vite)
- `api/` — Backend API server (Node.js)

## Getting started

### Sprint 0: Validate the API surface

Before writing any product code, run the Spotify API probe to confirm which endpoints work for a new app registered post-2024.

```bash
cd probe
npm install
cp .env.probe.example .env.probe
# Fill in SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET

# One-time: get a refresh token via browser login
npm run get-token

# Run the full probe suite
npm run probe
```

See [`probe/README.md`](probe/README.md) for full documentation.

The probe outputs `probe/results/probe-report-YYYY-MM-DD.json` — a machine-readable capability manifest. Commit this after each run. It is the source of truth for which Spotify endpoints are available to this app.

## MVP scope

1. User logs in with Spotify (Authorization Code + PKCE)
2. User types a natural language vibe description
3. App sends the description to Claude → receives 15 song suggestions
4. Each suggestion is validated against the Spotify search API
5. User sees confirmed tracks with artist names, selects some or all
6. Selected tracks are added to an existing playlist the user chooses

No audio capture, no playlist creation, no native app — ships as a mobile-friendly web app.
