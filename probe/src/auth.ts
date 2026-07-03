import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { ProbeConfig } from "./types.js";

const TOKEN_URL = "https://accounts.spotify.com/api/token";

function readRequired(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

export function loadProbeConfig(): ProbeConfig {
  const envPath = resolve(process.cwd(), ".env.probe");
  loadEnv({ path: envPath });

  return {
    spotifyClientId: readRequired("SPOTIFY_CLIENT_ID"),
    spotifyClientSecret: readRequired("SPOTIFY_CLIENT_SECRET"),
    spotifyRefreshToken: process.env.SPOTIFY_REFRESH_TOKEN || undefined,
    testPlaylistId: process.env.TEST_PLAYLIST_ID || undefined,
    probeTrackId: process.env.PROBE_TRACK_ID || "4u7EnebtmKWzUH433cf5Qv",
    probeTrackIsrc: process.env.PROBE_TRACK_ISRC || "GBUM71029604",
    probeArtistId: process.env.PROBE_ARTIST_ID || "1dfeR4HaWDbWqFHLkxsg1d",
    probePublicPlaylistId:
      process.env.PROBE_PUBLIC_PLAYLIST_ID || "37i9dQZF1DXcBWIGoYBM5M",
    envPath,
  };
}

export async function getClientCredentialsToken(config: ProbeConfig): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
  });
  const basic = Buffer.from(
    `${config.spotifyClientId}:${config.spotifyClientSecret}`,
  ).toString("base64");

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok || typeof json.access_token !== "string") {
    throw new Error(`Client credentials failed: ${res.status} ${JSON.stringify(json)}`);
  }
  return json.access_token;
}

export async function refreshUserToken(
  config: ProbeConfig,
): Promise<{ accessToken: string; refreshToken?: string }> {
  if (!config.spotifyRefreshToken) {
    throw new Error("SPOTIFY_REFRESH_TOKEN is not set.");
  }

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: config.spotifyRefreshToken,
    client_id: config.spotifyClientId,
  });
  const basic = Buffer.from(
    `${config.spotifyClientId}:${config.spotifyClientSecret}`,
  ).toString("base64");

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
  const json = (await res.json()) as Record<string, unknown>;
  if (!res.ok || typeof json.access_token !== "string") {
    throw new Error(`Refresh token failed: ${res.status} ${JSON.stringify(json)}`);
  }
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === "string" ? json.refresh_token : undefined,
  };
}
