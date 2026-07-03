export type ProbeStatus =
  | 'PASS'
  | 'FAIL_EXPECTED'    // predicted failure (deprecated endpoint) — confirmed
  | 'FAIL_UNEXPECTED'  // predicted pass, got failure — needs investigation
  | 'PASS_UNEXPECTED'  // predicted fail, but it worked — document carefully
  | 'SKIP'             // requires auth not available in this run
  | 'RATE_LIMITED';    // 429 received, probe skipped after backoff

export interface ProbeResult {
  id: string;
  name: string;
  method: string;
  path: string;
  status: ProbeStatus;
  httpStatus: number | null;
  latencyMs: number;
  responseShape: Record<string, string> | null;
  errorBody: unknown | null;
  notes: string;
  timestamp: string;
}

export interface CapabilityReport {
  generatedAt: string;
  spotifyAppClientId: string;
  authFlows: {
    clientCredentials: boolean;
    pkce: boolean;
  };
  endpointsWorking: string[];
  endpointsFailing: string[];
  endpointsUnexpected: string[];
  previewUrlCoverage: number;
  searchResultCap: number;
  mvpBlockers: string[];
  probes: ProbeResult[];
}

export interface ProbeConfig {
  clientCredentialsToken: string;
  userToken: string | null;
  headless: boolean;
  only: string | null;
  skip: string[];
  trackId: string;
  trackIsrc: string;
  artistId: string;
  publicPlaylistId: string;
  testPlaylistId: string | null;
}
