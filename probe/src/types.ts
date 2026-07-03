export type ProbeStatus =
  | "PASS"
  | "FAIL_EXPECTED"
  | "FAIL_UNEXPECTED"
  | "PASS_UNEXPECTED"
  | "SKIP"
  | "RATE_LIMITED";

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
  spotifyClientId: string;
  spotifyClientSecret: string;
  spotifyRefreshToken?: string;
  testPlaylistId?: string;
  probeTrackId: string;
  probeTrackIsrc: string;
  probeArtistId: string;
  probePublicPlaylistId: string;
  envPath: string;
}

export interface ProbeMetrics {
  previewUrlCoverage?: number;
  searchResultCap?: number;
}
