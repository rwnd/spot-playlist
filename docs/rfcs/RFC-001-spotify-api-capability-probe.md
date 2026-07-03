# RFC-001: Spotify API Capability Probe

**Status:** Proposed
**Author:** VibeQueue
**Created:** 2026-07-03
**Target:** Pre-MVP · Sprint 0
**Estimated effort:** 1–2 days

---

## 1. Problem Statement

Before writing a single line of product code, we need ground truth on exactly which Spotify Web API endpoints are accessible to a new app registered today (post-November 2024 restrictions, post-February 2026 migration). All existing documentation, tutorials, and Stack Overflow answers are stale. The February 2026 migration renamed endpoint paths, removed batch endpoints, capped search results at 10 per request, and removed playlist creation for arbitrary users. The November 2024 change killed Recommendations, Audio Features, Audio Analysis, Related Artists, and Featured Playlists for new apps.

Running the product build on assumptions about what works will cause integration failures mid-sprint. This RFC specifies a CLI probe script that runs a structured battery of API calls against a real Spotify app credential, logs exactly what succeeds and what fails, and produces a machine-readable capability report that locks in the actual API surface for the MVP build.

---

## 2. Goals

- Confirm which endpoints are live, renamed, or dead for a net-new Spotify app (registered after Nov 2024)
- Confirm auth flows work: Authorization Code + PKCE (mobile path) and Client Credentials (backend path)
- Confirm exact response shapes for every endpoint the product depends on
- Confirm search result cap and pagination behavior (Feb 2026 change: max 10 per request)
- Confirm playlist write endpoints use the new `/items` path, not the deprecated `/tracks` path
- Confirm whether `GET /me/playlists` still works (it was not in the Feb 2026 removal list, but verify)
- Confirm 30-second preview URLs are still present on track objects (these have historically been removed silently for some markets)
- Produce a `probe-report.json` that the rest of the codebase can import as a capability manifest
- Flag any endpoint that returns 403 with `PERMISSION_MISSING` vs 404 (endpoint gone) vs 401 (auth issue) — these are different failure modes with different remedies

## 3. Non-Goals

- This is not a load test or rate-limit stress test
- This script does not write production data — all playlist writes go to a dedicated test playlist, all writes are rolled back (items removed) at the end
- This does not test the AudD or Anthropic APIs — those are separate probes
- This does not test the Web Playback SDK or streaming — metadata and playlist management only

---

## 4. Auth Strategy

The script needs two auth flows because the MVP uses both:

**Flow A — Client Credentials (no user)**
Used for: catalog search, track metadata lookup. Does not require user login. Automated, runs in CI.

**Flow B — Authorization Code + PKCE (with user)**
Used for: reading user playlists, writing to playlists, reading user profile (`GET /me`). Requires a one-time browser login to get a refresh token, which is then stored in `.env` and reused for all subsequent probe runs.

The script should support a `--headless` flag that skips Flow B tests if no refresh token is present, so it can run in CI without a browser. The first run requires interactive login; subsequent runs use the stored refresh token.

**Required scopes for Flow B:**
```
playlist-read-private
playlist-read-collaborative
playlist-modify-public
playlist-modify-private
user-read-private
user-read-email
user-library-read
```

---

## 5. Endpoint Probe Specification

Each probe is a named test with: the HTTP method + path, the expected HTTP status for a working endpoint, what constitutes a pass, and what the failure modes mean.

### 5.1 Auth probes

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| AUTH-01 | Client credentials token | POST | `/api/token` | 200 + `access_token` present |
| AUTH-02 | PKCE token refresh | POST | `/api/token` (refresh_token grant) | 200 + new `access_token` |
| AUTH-03 | Get current user profile | GET | `/me` | 200 + `id`, `country`, `product` fields present |
| AUTH-04 | Confirm user has Premium | — | derived from AUTH-03 | `product === "premium"` (required for playback SDK, good to know now) |

### 5.2 Search probes

These are the critical ones given the Feb 2026 cap change (max 10 results per request).

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| SRCH-01 | Basic track search | GET | `/search?q=bohemian+rhapsody&type=track&limit=10` | 200 + items array, at least 1 result |
| SRCH-02 | Search result cap | GET | `/search?q=love&type=track&limit=50` | Verify actual items returned ≤ 10 (cap enforcement) |
| SRCH-03 | Search pagination | GET | `/search?q=love&type=track&limit=10&offset=10` | 200 + different items than offset=0 |
| SRCH-04 | Search by ISRC | GET | `/search?q=isrc:GBUM71029604&type=track` | 200 + known track returned (use a well-known ISRC) |
| SRCH-05 | Artist search | GET | `/search?q=radiohead&type=artist` | 200 + artist object with `id`, `genres` |
| SRCH-06 | Multi-type search | GET | `/search?q=ok+computer&type=track,album,artist` | 200 + all three `tracks`, `albums`, `artists` keys in response |
| SRCH-07 | Market filter | GET | `/search?q=radiohead&type=track&market=IN` | 200 + results (relevant for India market) |
| SRCH-08 | Preview URL presence | — | Derived from SRCH-01 | Check % of tracks in result with non-null `preview_url` — log the ratio |

### 5.3 Track metadata probes

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| TRK-01 | Get single track | GET | `/tracks/{id}` | 200 + full track object |
| TRK-02 | Audio features (expect FAIL) | GET | `/audio-features/{id}` | Expect 403 or 404 — **document exact status and error body** |
| TRK-03 | Audio analysis (expect FAIL) | GET | `/audio-analysis/{id}` | Expect 403 or 404 — **document exact status and error body** |
| TRK-04 | Track `available_markets` field | — | Derived from TRK-01 | Log whether `available_markets` is present (was removed from some response objects) |

### 5.4 Artist probes

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| ART-01 | Get artist | GET | `/artists/{id}` | 200 + `genres`, `popularity` present |
| ART-02 | Artist top tracks (expect FAIL) | GET | `/artists/{id}/top-tracks` | Expect 404 — removed Feb 2026. **Document exact response** |
| ART-03 | Related artists (expect FAIL) | GET | `/artists/{id}/related-artists` | Expect 403 or 404 — removed Nov 2024. **Document exact response** |
| ART-04 | Artist albums | GET | `/artists/{id}/albums?limit=10` | 200 + albums array (alternative discovery path) |

### 5.5 Recommendations probe (expect FAIL)

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| REC-01 | Recommendations (expect FAIL) | GET | `/recommendations?seed_tracks={id}&limit=5` | Expect 403 — removed Nov 2024. **Document exact error body** |

### 5.6 Playlist probes (requires Flow B auth)

These are the most critical — these are the write paths the product depends on.

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| PL-01 | Get current user's playlists | GET | `/me/playlists?limit=10` | 200 + items array with playlist objects |
| PL-02 | Create playlist (new endpoint, own user) | POST | `/me/playlists` | 200/201 + playlist object with `id` — **note: old `POST /users/{id}/playlists` was removed Feb 2026, this is the replacement** |
| PL-03 | Get playlist details | GET | `/playlists/{id}` | 200 + playlist object |
| PL-04 | Get playlist items (new path) | GET | `/playlists/{id}/items` | 200 + items array (renamed from `/tracks` Feb 2026) |
| PL-05 | Get playlist tracks (old path, expect FAIL or redirect) | GET | `/playlists/{id}/tracks` | Document whether this 404s or redirects |
| PL-06 | Add items to playlist (new path) | POST | `/playlists/{id}/items` | 201 + `snapshot_id` — add 2 known track URIs to test playlist |
| PL-07 | Add items (old path, expect FAIL) | POST | `/playlists/{id}/tracks` | Document whether 404 or redirect |
| PL-08 | Remove playlist items | DELETE | `/playlists/{id}/items` | 200 — remove the tracks added in PL-06 (cleanup) |
| PL-09 | Update playlist items order | PUT | `/playlists/{id}/items` | 200 + `snapshot_id` |
| PL-10 | Playlist items pagination | GET | `/playlists/{id}/items?limit=10&offset=0` | 200 + verify pagination works for playlist > 10 items |
| PL-11 | Playlist items for non-owned playlist | GET | `/playlists/{public_playlist_id}/items` | **Expected behavior per Feb 2026: `items` field absent, only metadata returned. Document exact response shape.** |

### 5.7 User library probes (requires Flow B auth)

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| LIB-01 | Get saved tracks | GET | `/me/tracks?limit=10` | 200 + items array |
| LIB-02 | Check saved tracks (new unified endpoint) | GET | `/me/library/contains?ids={id}` | 200 + boolean array (new unified endpoint from Feb 2026) |
| LIB-03 | Old check saved tracks (expect FAIL) | GET | `/me/tracks/contains?ids={id}` | Expect 404 — removed Feb 2026 |

### 5.8 Browse probes (expect FAILs)

| ID | Test | Method | Path | Pass condition |
|----|------|--------|------|----------------|
| BRW-01 | New releases (expect FAIL) | GET | `/browse/new-releases` | Expect 404 — removed Feb 2026 |
| BRW-02 | Featured playlists (expect FAIL) | GET | `/browse/featured-playlists` | Expect 403 — removed Nov 2024 |

---

## 6. Script Architecture

### 6.1 Tech stack

- **Runtime:** Node.js 20+ (no framework overhead, native `fetch` available)
- **Language:** TypeScript (type the response shapes — this is documentation as much as it is a script)
- **Dependencies:** zero production dependencies. Use only Node built-ins + `dotenv` for env loading. No axios, no SDK wrappers — we want raw HTTP so we see exactly what the API returns without any library abstraction hiding errors
- **Output:** stdout for human-readable progress + `probe-report.json` written to project root

### 6.2 File structure

```
/probe
  index.ts          # entry point, orchestrator
  auth.ts           # token management (client credentials + PKCE refresh)
  probes/
    auth.ts         # AUTH-01 through AUTH-04
    search.ts       # SRCH-01 through SRCH-08
    tracks.ts       # TRK-01 through TRK-04
    artists.ts      # ART-01 through ART-04
    recommendations.ts  # REC-01
    playlists.ts    # PL-01 through PL-11
    library.ts      # LIB-01 through LIB-03
    browse.ts       # BRW-01 through BRW-02
  reporter.ts       # collects results, writes probe-report.json
  types.ts          # ProbeResult, ProbeStatus, CapabilityReport types
.env.probe          # CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, TEST_PLAYLIST_ID
```

### 6.3 Core types

```typescript
// types.ts

type ProbeStatus =
  | 'PASS'
  | 'FAIL_EXPECTED'   // we predicted this would fail (deprecated endpoint) — confirmed
  | 'FAIL_UNEXPECTED' // we predicted pass, got failure — needs investigation
  | 'PASS_UNEXPECTED' // we predicted fail, but it worked — document carefully
  | 'SKIP';           // requires auth not available in this run

interface ProbeResult {
  id: string;                    // e.g. "SRCH-01"
  name: string;
  method: string;
  path: string;
  status: ProbeStatus;
  httpStatus: number | null;
  latencyMs: number;
  responseShape: Record<string, string> | null;  // top-level keys and their types
  errorBody: unknown | null;
  notes: string;
  timestamp: string;
}

interface CapabilityReport {
  generatedAt: string;
  spotifyAppClientId: string;    // partial, for traceability
  authFlows: {
    clientCredentials: boolean;
    pkce: boolean;
  };
  endpointsWorking: string[];    // probe IDs
  endpointsFailing: string[];
  endpointsUnexpected: string[]; // both unexpected passes and unexpected fails
  previewUrlCoverage: number;    // 0–1 ratio from SRCH-08
  searchResultCap: number;       // actual max from SRCH-02
  mvpBlockers: string[];         // any FAIL_UNEXPECTED on endpoints we depend on
  probes: ProbeResult[];
}
```

### 6.4 Probe runner pattern

Each probe module exports an async function `run(token: string): Promise<ProbeResult[]>`. The orchestrator calls them in sequence, collects results, and feeds them to the reporter. No parallelism — keep rate limit headroom clear, and sequential output is easier to read.

```typescript
// pattern for a single probe (illustrative, not final code)
async function probeSearchBasic(token: string): Promise<ProbeResult> {
  const start = Date.now();
  const url = 'https://api.spotify.com/v1/search?q=bohemian+rhapsody&type=track&limit=10';

  let httpStatus: number | null = null;
  let responseShape: Record<string, string> | null = null;
  let errorBody: unknown = null;
  let status: ProbeStatus = 'SKIP';
  let notes = '';

  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });
    httpStatus = res.status;
    const body = await res.json();

    if (res.ok) {
      responseShape = Object.fromEntries(
        Object.entries(body).map(([k, v]) => [k, Array.isArray(v) ? 'array' : typeof v])
      );
      const itemCount = body?.tracks?.items?.length ?? 0;
      notes = `Returned ${itemCount} tracks`;
      status = 'PASS';
    } else {
      errorBody = body;
      status = 'FAIL_UNEXPECTED';
      notes = `Expected 200, got ${res.status}`;
    }
  } catch (err) {
    notes = `Network error: ${String(err)}`;
    status = 'FAIL_UNEXPECTED';
  }

  return {
    id: 'SRCH-01',
    name: 'Basic track search',
    method: 'GET',
    path: url,
    status,
    httpStatus,
    latencyMs: Date.now() - start,
    responseShape,
    errorBody,
    notes,
    timestamp: new Date().toISOString(),
  };
}
```

### 6.5 Test playlist setup

For the playlist write probes (PL-02 through PL-11), the script needs a designated test playlist. On first run, if `TEST_PLAYLIST_ID` is not set in `.env.probe`, the script creates one named `[VibeQueue Probe — DO NOT DELETE]` and writes the ID back to `.env.probe`. On subsequent runs it reuses it. At the end of every run, PL-08 (remove items) cleans up any tracks added during the run — the playlist remains but ends up empty.

### 6.6 Rate limiting

Insert a 200ms delay between each probe call. The Spotify API rate limit is not publicly documented as a specific number but in practice 429s start appearing under sustained bursts. 200ms = ~5 req/sec, which is conservative and safe for a one-time probe script.

If a 429 is received, log it as a special status `RATE_LIMITED`, wait `Retry-After` seconds (or 10s default), retry once, and if it fails again mark the probe SKIP with a note.

---

## 7. Environment Setup

```bash
# .env.probe
SPOTIFY_CLIENT_ID=
SPOTIFY_CLIENT_SECRET=
SPOTIFY_REFRESH_TOKEN=       # obtained once via interactive PKCE login
TEST_PLAYLIST_ID=            # auto-populated on first run

# Well-known IDs used in probes — use stable, popular items
PROBE_TRACK_ID=4u7EnebtmKWzUH433cf5Qv       # Bohemian Rhapsody
PROBE_TRACK_ISRC=GBUM71029604
PROBE_ARTIST_ID=1dfeR4HaWDbWqFHLkxsg1d      # Queen
PROBE_PUBLIC_PLAYLIST_ID=37i9dQZF1DXcBWIGoYBM5M  # Today's Top Hits (owned by Spotify)
```

The interactive PKCE login for obtaining the initial refresh token is done separately via a minimal one-page HTML + Node server that ships with the probe (`/probe/get-token.ts`). Run it once, paste the refresh token into `.env.probe`, never touch it again until it expires (they don't expire unless revoked).

---

## 8. Output

### 8.1 Stdout (during run)

```
[VibeQueue API Probe] 2026-07-03T09:00:00Z
Spotify App: AbCd1234...

── AUTH ──────────────────────────────────────
✓ AUTH-01  Client credentials token       [200]  42ms
✓ AUTH-02  PKCE token refresh             [200]  89ms
✓ AUTH-03  Get current user profile       [200]  67ms
  → product: premium, country: IN
✓ AUTH-04  Premium confirmed

── SEARCH ────────────────────────────────────
✓ SRCH-01  Basic track search             [200]  134ms  10 tracks returned
⚠ SRCH-02  Search result cap              [200]  98ms   limit=50 → actual=10 (CAP CONFIRMED)
✓ SRCH-03  Search pagination              [200]  110ms
✓ SRCH-04  Search by ISRC                 [200]  144ms
✓ SRCH-05  Artist search                  [200]  88ms
✓ SRCH-06  Multi-type search              [200]  121ms
✓ SRCH-07  Market filter IN               [200]  98ms
  → preview_url coverage: 73% (7/10 tracks have preview_url)

── TRACKS ────────────────────────────────────
✓ TRK-01  Get single track                [200]  55ms
✗ TRK-02  Audio features (expected fail)  [403]  44ms  FAIL_EXPECTED ✓
  → {"error":{"status":403,"message":"Forbidden"}}
✗ TRK-03  Audio analysis (expected fail)  [403]  41ms  FAIL_EXPECTED ✓

...

── SUMMARY ───────────────────────────────────
Total probes:    32
PASS:            22
FAIL_EXPECTED:    8  (all predicted deprecated endpoints)
FAIL_UNEXPECTED:  0  ← MVP is unblocked
SKIP:             2  (BRW-01, BRW-02 — no browse scope)

MVP blockers: none

Report written to: probe-report.json
```

### 8.2 probe-report.json

Full machine-readable output per the `CapabilityReport` type. This file gets committed to the repo. Every future developer, AI assistant, or CI step working on this codebase consults it instead of guessing about the API surface.

Fields of particular interest for downstream use:
- `previewUrlCoverage` — if below 0.5, the "30s preview" feature needs a fallback UX
- `searchResultCap` — drives pagination strategy throughout the product
- `mvpBlockers` — if non-empty, stop and investigate before any other work
- `endpointsWorking` — exact list of probe IDs that passed; product code may only use these

---

## 9. MVP Blocker Criteria

The probe run produces a binary go/no-go on the following four capabilities. If any of these are `FAIL_UNEXPECTED`, the MVP build does not start until resolved:

| # | Capability | Probe IDs | Why it's a blocker |
|---|------------|-----------|-------------------|
| 1 | Can search catalog by text | SRCH-01, SRCH-03 | Core discovery loop |
| 2 | Can search by ISRC | SRCH-04 | Required for AudD → Spotify track resolution |
| 3 | Can read user's playlists | PL-01 | Required for playlist selection UI |
| 4 | Can add tracks to playlist | PL-06 | The only write operation the product does |

Everything else — preview URLs, library endpoints, market filtering — is degradable. These four are not.

---

## 10. Running the Probe

```bash
# Install (zero prod deps, only dev)
cd probe && npm install

# First run (needs browser for PKCE)
npm run probe

# Headless (CI, no browser required)
npm run probe -- --headless

# Single category
npm run probe -- --only=playlists

# Re-run with existing tokens, skip auth probes
npm run probe -- --skip=auth
```

---

## 11. Acceptance Criteria

This RFC is done when:

- [ ] All 32 probes run end-to-end without crashing
- [ ] `probe-report.json` is generated and committed to `/probe/results/probe-report-YYYY-MM-DD.json`
- [ ] Zero `FAIL_UNEXPECTED` results (or each one has a written explanation + workaround in the report)
- [ ] `mvpBlockers` array is empty
- [ ] The four MVP blocker capabilities (section 9) all show PASS
- [ ] Preview URL coverage ratio is documented
- [ ] Search result cap is confirmed and documented
- [ ] Old deprecated endpoint paths (the Feb 2026 `/tracks` → `/items` rename) are confirmed dead so no one accidentally uses them
- [ ] README in `/probe` explains how to obtain a refresh token for first run

---

## 12. Out of Scope for RFC-001 (Future RFCs)

- **RFC-002:** AudD API probe — same structure, tests fingerprint accuracy, latency, pricing tier limits
- **RFC-003:** Anthropic API probe — tests Claude response shape for the LLM discovery prompt, measures token cost per query, validates catalog hallucination rate
- **RFC-004:** React Native scaffold — first actual product code, gated on RFC-001 through RFC-003 results
