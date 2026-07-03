# VibeQueue

A companion app for Spotify: describe a vibe in natural language, get validated track suggestions, and add them to an existing playlist.

## Monorepo structure

| Package | Status | Description |
|---------|--------|-------------|
| [`probe/`](./probe/) | **Active** | RFC-001 Spotify API capability probe — validates which endpoints work for new apps |
| `app/` | Planned | Mobile-friendly web app (post-probe) |

## Getting started

Sprint 0 starts with the API probe. See [`probe/README.md`](./probe/README.md) for setup and usage.

```bash
# Install dependencies
npm install

# Run the Spotify API probe (requires credentials — see probe README)
npm run probe
```

## Development

- **Node.js 20+** required
- Probe must pass with zero MVP blockers before product work begins (RFC-001)
