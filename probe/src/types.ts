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
  previewUrlCoverage: number | null; // 0-1 ratio from SRCH-08
  searchResultCap: number | null; // actual max from SRCH-02
  mvpBlockers: string[]; // any FAIL_UNEXPECTED on endpoints we depend on
  probes: ProbeResult[];
}

/** Shared mutable scratchpad probes can use to hand derived metrics back to the reporter. */
export interface ProbeMetrics {
  previewUrlCoverage: number | null;
  searchResultCap: number | null;
  userProfile: { id?: string; country?: string; product?: string } | null;
}

export type ProbeCategory =
  | 'auth'
  | 'search'
  | 'tracks'
  | 'artists'
  | 'recommendations'
  | 'playlists'
  | 'library'
  | 'browse';

export const ALL_CATEGORIES: ProbeCategory[] = [
  'auth',
  'search',
  'tracks',
  'artists',
  'recommendations',
  'playlists',
  'library',
  'browse',
];
