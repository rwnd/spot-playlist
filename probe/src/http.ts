import { setTimeout as delay } from 'node:timers/promises';
import type { ProbeHttpResponse } from './types.js';

export const SPOTIFY_ACCOUNTS_BASE_URL = 'https://accounts.spotify.com';
export const SPOTIFY_API_BASE_URL = 'https://api.spotify.com/v1';

export async function spotifyFetch<T = unknown>(
  pathOrUrl: string,
  init: RequestInit,
): Promise<ProbeHttpResponse<T>> {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${SPOTIFY_API_BASE_URL}${pathOrUrl}`;
  const first = await timedFetch<T>(url, init);

  if (!first.rateLimited) {
    return first;
  }

  const waitSeconds = first.retryAfterSeconds ?? 10;
  await delay(waitSeconds * 1000);
  return timedFetch<T>(url, init);
}

export async function probeDelay(): Promise<void> {
  await delay(200);
}

export function summarizeShape(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, typeName(item)]),
  );
}

function typeName(value: unknown): string {
  if (Array.isArray(value)) {
    return 'array';
  }

  if (value === null) {
    return 'null';
  }

  return typeof value;
}

async function timedFetch<T>(url: string, init: RequestInit): Promise<ProbeHttpResponse<T>> {
  const start = Date.now();
  const res = await fetch(url, init);
  const body = await readJson<T>(res);
  const retryAfterHeader = res.headers.get('retry-after');
  const retryAfterSeconds = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : null;

  return {
    httpStatus: res.status,
    body,
    responseShape: summarizeShape(body),
    latencyMs: Date.now() - start,
    rateLimited: res.status === 429,
    retryAfterSeconds: Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : null,
  };
}

async function readJson<T>(res: Response): Promise<T | null> {
  const text = await res.text();
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return { raw: text } as T;
  }
}
