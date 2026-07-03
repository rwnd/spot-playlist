import { resolve } from "node:path";
import { getClientCredentialsToken, loadProbeConfig, refreshUserToken } from "./auth.js";
import { runAuthProbes } from "./probes/auth.js";
import { runArtistProbes } from "./probes/artists.js";
import { runBrowseProbes } from "./probes/browse.js";
import { runLibraryProbes } from "./probes/library.js";
import { runPlaylistProbes } from "./probes/playlists.js";
import { runRecommendationProbe } from "./probes/recommendations.js";
import { runSearchProbes } from "./probes/search.js";
import { runTrackProbes } from "./probes/tracks.js";
import { writeCapabilityReport } from "./reporter.js";
import { ProbeMetrics, ProbeResult } from "./types.js";
import { delay, formatConsoleResult, maskClientId } from "./utils.js";

const CATEGORY_ORDER = [
  "auth",
  "search",
  "tracks",
  "artists",
  "recommendations",
  "playlists",
  "library",
  "browse",
] as const;

type Category = (typeof CATEGORY_ORDER)[number];

function parseListArg(name: string): Set<string> {
  const arg = process.argv.find((entry) => entry.startsWith(`--${name}=`));
  if (!arg) {
    return new Set();
  }
  const raw = arg.split("=", 2)[1] ?? "";
  return new Set(
    raw
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean),
  );
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function shouldRunCategory(
  category: Category,
  onlySet: Set<string>,
  skipSet: Set<string>,
): boolean {
  if (onlySet.size > 0 && !onlySet.has(category)) {
    return false;
  }
  return !skipSet.has(category);
}

function printSection(title: string): void {
  console.log(`\n── ${title.toUpperCase()} ────────────────────────────────────`);
}

function printSummary(results: ProbeResult[], outputPath: string, blockers: string[]): void {
  const count = (status: string) => results.filter((item) => item.status === status).length;
  console.log("\n── SUMMARY ───────────────────────────────────");
  console.log(`Total probes:     ${results.length}`);
  console.log(`PASS:             ${count("PASS")}`);
  console.log(`FAIL_EXPECTED:    ${count("FAIL_EXPECTED")}`);
  console.log(`FAIL_UNEXPECTED:  ${count("FAIL_UNEXPECTED")}`);
  console.log(`PASS_UNEXPECTED:  ${count("PASS_UNEXPECTED")}`);
  console.log(`RATE_LIMITED:     ${count("RATE_LIMITED")}`);
  console.log(`SKIP:             ${count("SKIP")}`);
  console.log(
    blockers.length === 0
      ? "MVP blockers:     none"
      : `MVP blockers:     ${blockers.join(", ")}`,
  );
  console.log(`Report written to: ${outputPath}`);
}

async function main(): Promise<void> {
  const config = loadProbeConfig();
  const headless = hasFlag("headless");
  const onlySet = parseListArg("only");
  const skipSet = parseListArg("skip");

  console.log(`[VibeQueue API Probe] ${new Date().toISOString()}`);
  console.log(`Spotify App: ${maskClientId(config.spotifyClientId)}`);

  let appToken: string | null = null;
  let userToken: string | null = null;
  const allResults: ProbeResult[] = [];
  const metrics: ProbeMetrics = {};

  if (shouldRunCategory("auth", onlySet, skipSet)) {
    printSection("auth");
    const output = await runAuthProbes({
      config,
      enablePkce: !headless,
    });
    appToken = output.appToken;
    userToken = output.userToken;
    for (const result of output.results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  } else {
    try {
      appToken = await getClientCredentialsToken(config);
    } catch {
      appToken = null;
    }
    if (!headless && config.spotifyRefreshToken) {
      try {
        userToken = (await refreshUserToken(config)).accessToken;
      } catch {
        userToken = null;
      }
    }
  }

  if (shouldRunCategory("search", onlySet, skipSet)) {
    printSection("search");
    const output = await runSearchProbes(config, appToken);
    metrics.previewUrlCoverage = output.previewUrlCoverage;
    metrics.searchResultCap = output.searchResultCap;
    for (const result of output.results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("tracks", onlySet, skipSet)) {
    printSection("tracks");
    const results = await runTrackProbes(config, appToken);
    for (const result of results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("artists", onlySet, skipSet)) {
    printSection("artists");
    const results = await runArtistProbes(config, appToken);
    for (const result of results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("recommendations", onlySet, skipSet)) {
    printSection("recommendations");
    const results = await runRecommendationProbe(config, appToken);
    for (const result of results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("playlists", onlySet, skipSet)) {
    printSection("playlists");
    const output = await runPlaylistProbes(config, userToken);
    if (output.resolvedTestPlaylistId && output.resolvedTestPlaylistId !== config.testPlaylistId) {
      config.testPlaylistId = output.resolvedTestPlaylistId;
    }
    for (const result of output.results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("library", onlySet, skipSet)) {
    printSection("library");
    const results = await runLibraryProbes(config, userToken);
    for (const result of results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  if (shouldRunCategory("browse", onlySet, skipSet)) {
    printSection("browse");
    const results = await runBrowseProbes(appToken);
    for (const result of results) {
      console.log(formatConsoleResult(result));
      allResults.push(result);
      await delay(200);
    }
  }

  const outputDir = resolve(process.cwd(), "results");
  const { report, outputPath } = await writeCapabilityReport({
    clientId: maskClientId(config.spotifyClientId),
    authClientCredentials: Boolean(appToken),
    authPkce: Boolean(userToken),
    probeResults: allResults,
    metrics,
    outputDir,
  });
  printSummary(allResults, outputPath, report.mvpBlockers);
}

main().catch((error) => {
  console.error(`[Probe Failed] ${String(error)}`);
  process.exitCode = 1;
});
