export type ProbeStatus =
  | 'PASS'
  | 'FAIL_EXPECTED'
  | 'FAIL_UNEXPECTED'
  | 'PASS_UNEXPECTED'
  | 'SKIP'
  | 'RATE_LIMITED';

export type ProbeSection =
  | 'AUTH'
  | 'SEARCH'
  | 'TRACKS'
  | 'ARTISTS'
  | 'RECOMMENDATIONS'
  | 'PLAYLISTS'
  | 'LIBRARY'
  | 'BROWSE';

export interface ProbeResult {
  id: string;
  section: ProbeSection;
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
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  testPlaylistId: string;
  probeTrackId: string;
  probeTrackIsrc: string;
  probeArtistId: string;
  probePublicPlaylistId: string;
  envPath: string;
  resultsDir: string;
}

export interface CliOptions {
  headless: boolean;
  only: Set<ProbeSection> | null;
  skip: Set<ProbeSection>;
}

export interface ProbeHttpResponse<T = unknown> {
  httpStatus: number;
  body: T | null;
  responseShape: Record<string, string> | null;
  latencyMs: number;
  rateLimited: boolean;
  retryAfterSeconds: number | null;
}

export interface ProbeContext {
  config: ProbeConfig;
  options: CliOptions;
  clientToken: string | null;
  userToken: string | null;
  shared: {
    currentUserId?: string;
    currentUserProduct?: string;
    currentUserCountry?: string;
    searchTrackId?: string;
    searchTrackUri?: string;
    searchArtistId?: string;
    previewUrlCoverage?: number;
    searchResultCap?: number;
    testPlaylistId?: string;
    playlistSnapshotId?: string;
    addedTrackUris?: string[];
  };
}

export interface SectionRunner {
  section: ProbeSection;
  run: (context: ProbeContext) => Promise<ProbeResult[]>;
}
