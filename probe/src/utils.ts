import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { ProbeResult, ProbeStatus } from "./types.js";

const SPOTIFY_BASE_URL = "https://api.spotify.com/v1";

export function spotifyUrl(path: string): string {
  return `${SPOTIFY_BASE_URL}${path}`;
}

export function maskClientId(clientId: string): string {
  if (clientId.length < 8) {
    return clientId;
  }
  return `${clientId.slice(0, 4)}...${clientId.slice(-4)}`;
}

export async function delay(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function inferShape(body: unknown): Record<string, string> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return null;
  }

  return Object.fromEntries(
    Object.entries(body as Record<string, unknown>).map(([key, value]) => [
      key,
      Array.isArray(value) ? "array" : typeof value,
    ]),
  );
}

export function dateStamp(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function ensureDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true });
}

async function safeParseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export interface HttpCallResult {
  response: Response;
  body: unknown;
  retriedAfterRateLimit: boolean;
}

export async function callSpotify(
  url: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<HttpCallResult> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${accessToken}`);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }

  const firstResponse = await fetch(url, { ...init, headers });
  const firstBody = await safeParseBody(firstResponse);

  if (firstResponse.status !== 429) {
    return { response: firstResponse, body: firstBody, retriedAfterRateLimit: false };
  }

  const retryAfter = Number(firstResponse.headers.get("Retry-After") ?? "10");
  await delay((Number.isFinite(retryAfter) ? retryAfter : 10) * 1000);

  const secondResponse = await fetch(url, { ...init, headers });
  const secondBody = await safeParseBody(secondResponse);

  return { response: secondResponse, body: secondBody, retriedAfterRateLimit: true };
}

interface BuildResultParams {
  id: string;
  name: string;
  method: string;
  path: string;
  startTime: number;
  response: Response | null;
  body: unknown;
  notes: string;
  status: ProbeStatus;
}

export function buildProbeResult(params: BuildResultParams): ProbeResult {
  return {
    id: params.id,
    name: params.name,
    method: params.method,
    path: params.path,
    status: params.status,
    httpStatus: params.response?.status ?? null,
    latencyMs: Date.now() - params.startTime,
    responseShape: params.response?.ok ? inferShape(params.body) : null,
    errorBody: params.response?.ok ? null : params.body,
    notes: params.notes,
    timestamp: nowIso(),
  };
}

export function expectedFailureStatus(
  actualStatus: number | null,
  allowed: number[],
): ProbeStatus {
  if (actualStatus === null) {
    return "FAIL_UNEXPECTED";
  }
  if (allowed.includes(actualStatus)) {
    return "FAIL_EXPECTED";
  }
  if (actualStatus >= 200 && actualStatus < 300) {
    return "PASS_UNEXPECTED";
  }
  return "FAIL_UNEXPECTED";
}

export function formatConsoleResult(result: ProbeResult): string {
  const marker =
    result.status === "PASS" || result.status === "FAIL_EXPECTED"
      ? "✓"
      : result.status === "PASS_UNEXPECTED"
        ? "⚠"
        : result.status === "SKIP"
          ? "-"
          : "✗";
  const statusCode = result.httpStatus === null ? "---" : String(result.httpStatus);
  const latency = `${result.latencyMs}ms`;
  return `${marker} ${result.id.padEnd(8)} ${result.name.padEnd(36)} [${statusCode}] ${latency} ${result.notes}`.trim();
}

export async function upsertEnvValue(
  envPath: string,
  key: string,
  value: string,
): Promise<void> {
  let content = "";
  try {
    content = await readFile(envPath, "utf8");
  } catch {
    // If the file does not exist, create it.
  }

  const line = `${key}=${value}`;
  const regex = new RegExp(`^${key}=.*$`, "m");
  let next = content;
  if (regex.test(content)) {
    next = content.replace(regex, line);
  } else {
    if (next.length > 0 && !next.endsWith("\n")) {
      next += "\n";
    }
    next += `${line}\n`;
  }

  await ensureDir(dirname(envPath));
  await writeFile(envPath, next, "utf8");
}

export async function appendLine(path: string, line: string): Promise<void> {
  await appendFile(path, `${line}\n`, "utf8");
}
