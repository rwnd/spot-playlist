# VibeQueue

A companion app for Spotify: describe a vibe or mood in natural language, get 15 AI-suggested songs validated against the real Spotify catalog, pick the ones you like, and add them to a playlist you already own.

> Describe → validate → add to playlist. No audio capture, no voice, no fingerprinting, no playlist creation.

This is a monorepo. Right now it contains the **Sprint 0 API probe** (see [RFC-001](docs/rfcs/RFC-001-spotify-api-capability-probe.md)); the web app itself will land in `apps/web` once the probe confirms the API surface the product depends on.

## Layout

```
/
├── probe/            Spotify Web API capability probe (RFC-001) — see probe/README.md
├── apps/              (future) the web app itself, added post-probe
├── docs/
│   └── rfcs/          Design docs / RFCs for this project
└── package.json       npm workspaces root
```

## Why a probe first

Spotify's API surface has shifted twice recently (Nov 2024 and Feb 2026 changes), and a lot of assumptions baked into tutorials/SDKs are stale. Before writing product code we run a scripted battery of real API calls — see [`probe/`](probe/) — and commit the resulting capability report so the product build works from ground truth instead of guesses.

## Getting started

```bash
npm install
cd probe && cp .env.probe.example .env.probe   # fill in Spotify app credentials
npm run get-token --workspace=probe            # one-time interactive login (Flow B)
npm run probe --workspace=probe                # run the full probe battery
```

See [`probe/README.md`](probe/README.md) for full details, flags, and how the report is used downstream.
