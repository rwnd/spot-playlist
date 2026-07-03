export type ProbeStatus =
  | 'PASS'
  | 'FAIL_EXPECTED'
  | 'FAIL_UNEXPECTED'
  | 'PASS_UNEXPECTED'
  | 'SKIP';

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
  previewUrlCoverage: number | null;
  searchResultCap: number | null;
  mvpBlockers: string[];
  probes: ProbeResult[];
}

export interface ProbeConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string | null;
  testPlaylistId: string | null;
  probeTrackId: string;
  probeTrackIsrc: string;
  probeArtistId: string;
  probePublicPlaylistId: string;
}

export interface ProbeContext {
  config: ProbeConfig;
  clientCredentialsToken: string | null;
  userToken: string | null;
  headless: boolean;
  /** Mutable — set by playlist probes when auto-creating test playlist */
  testPlaylistId: string | null;
  /** Shared state between probes in a category */
  state: {
    searchBasicItems: unknown[] | null;
    searchCapCount: number | null;
    searchOffset0Ids: string[] | null;
    singleTrack: Record<string, unknown> | null;
    userProduct: string | null;
    userCountry: string | null;
    addedTrackUris: string[];
    playlistItemCount: number | null;
  };
}

export const MVP_BLOCKER_PROBES = [
  'SRCH-01',
  'SRCH-03',
  'SRCH-04',
  'PL-01',
  'PL-06',
] as const;

export const PROBE_DELAY_MS = 200;

export const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
export const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
