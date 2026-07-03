export type ProbeStatus =
  | 'PASS'
  | 'FAIL_EXPECTED' // we predicted this would fail (deprecated endpoint) — confirmed
  | 'FAIL_UNEXPECTED' // we predicted pass, got failure — needs investigation
  | 'PASS_UNEXPECTED' // we predicted fail, but it worked — document carefully
  | 'SKIP'; // requires auth not available in this run

export interface ProbeResult {
  id: string; // e.g. "SRCH-01"
  name: string;
  method: string;
  path: string;
  status: ProbeStatus;
  httpStatus: number | null;
  latencyMs: number;
  responseShape: Record<string, string> | null; // top-level keys and their types
  errorBody: unknown | null;
  notes: string;
  timestamp: string;
}

export interface CapabilityReport {
  generatedAt: string;
  spotifyAppClientId: string; // partial, for traceability
  authFlows: {
    clientCredentials: boolean;
    pkce: boolean;
  };
  endpointsWorking: string[]; // probe IDs
  endpointsFailing: string[];
  endpointsUnexpected: string[]; // both unexpected passes and unexpected fails
  previewUrlCoverage: number | null; // 0–1 ratio from SRCH-08
  searchResultCap: number | null; // actual max from SRCH-02
  mvpBlockers: string[]; // any FAIL_UNEXPECTED on endpoints we depend on
  probes: ProbeResult[];
}

/** How the runner should interpret the HTTP outcome of a probe. */
export type Expectation =
  | 'pass' // we expect this endpoint to work; failure is FAIL_UNEXPECTED
  | 'fail' // we expect this endpoint to be dead; success is PASS_UNEXPECTED
  | 'document'; // no strong prediction — record whatever happens (success => PASS, failure => FAIL_EXPECTED)

export interface ProbeConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string | null;
  redirectUri: string;
  testPlaylistId: string | null;
  probeTrackId: string;
  probeTrackId2: string;
  probeTrackIsrc: string;
  probeArtistId: string;
  probePublicPlaylistId: string;
  /** Path of the .env.probe file in use, so TEST_PLAYLIST_ID can be persisted back. */
  envFilePath: string;
}

/** Mutable state shared across probe modules within a single run. */
export interface ProbeArtifacts {
  userId?: string;
  userProduct?: string;
  previewUrlCoverage?: number;
  searchResultCap?: number;
  trackBody?: Record<string, unknown>;
  testPlaylistId?: string;
  /** Track URIs successfully added during PL-06/PL-07, for cleanup in PL-08. */
  addedTrackUris?: string[];
  /** Which write path actually worked, informing the MVP blocker check. */
  addItemsPathWorking?: '/items' | '/tracks' | null;
}

export interface ProbeContext {
  cfg: ProbeConfig;
  appToken: string | null;
  userToken: string | null;
  headless: boolean;
  artifacts: ProbeArtifacts;
}

export interface ProbeSuite {
  category: string;
  title: string;
  run(ctx: ProbeContext): Promise<ProbeResult[]>;
}
