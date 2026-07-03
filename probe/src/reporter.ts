import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { CapabilityReport, ProbeMetrics, ProbeResult } from "./types.js";
import { dateStamp, ensureDir } from "./utils.js";

const MVP_BLOCKER_IDS = ["SRCH-01", "SRCH-03", "SRCH-04", "PL-01", "PL-06"];

export async function writeCapabilityReport(params: {
  clientId: string;
  authClientCredentials: boolean;
  authPkce: boolean;
  probeResults: ProbeResult[];
  metrics: ProbeMetrics;
  outputDir: string;
}): Promise<{ report: CapabilityReport; outputPath: string }> {
  const endpointsWorking = params.probeResults
    .filter((result) => result.status === "PASS")
    .map((result) => result.id);

  const endpointsFailing = params.probeResults
    .filter((result) =>
      ["FAIL_EXPECTED", "FAIL_UNEXPECTED", "RATE_LIMITED"].includes(result.status),
    )
    .map((result) => result.id);

  const endpointsUnexpected = params.probeResults
    .filter((result) => ["FAIL_UNEXPECTED", "PASS_UNEXPECTED"].includes(result.status))
    .map((result) => result.id);

  const mvpBlockers = MVP_BLOCKER_IDS.filter((id) => {
    const probe = params.probeResults.find((result) => result.id === id);
    return !probe || probe.status !== "PASS";
  });

  const report: CapabilityReport = {
    generatedAt: new Date().toISOString(),
    spotifyAppClientId: params.clientId,
    authFlows: {
      clientCredentials: params.authClientCredentials,
      pkce: params.authPkce,
    },
    endpointsWorking,
    endpointsFailing,
    endpointsUnexpected,
    previewUrlCoverage: params.metrics.previewUrlCoverage ?? 0,
    searchResultCap: params.metrics.searchResultCap ?? 0,
    mvpBlockers,
    probes: params.probeResults,
  };

  await ensureDir(params.outputDir);
  const outputPath = join(params.outputDir, `probe-report-${dateStamp()}.json`);
  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  return { report, outputPath };
}
