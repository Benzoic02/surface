import fs from "node:fs";
import path from "node:path";
import { getPublicGitHubIntegration, getBenchmarkGitHubIntegration, getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { buildRealBenchmarkRecord, calculateRealBenchmarkMetrics, type BenchmarkManifestEntry, validateBenchmarkManifestEntry } from "@/lib/analysis/benchmark";

type ManifestEntryShape = Partial<BenchmarkManifestEntry> & {
  owner?: string;
  repository?: string;
  pullNumber?: number;
  category?: string;
  humanDecision?: string;
  humanPriority?: string;
};

async function main() {
  const manifestPath = path.resolve(process.cwd(), "benchmarks/public-benchmark-manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as { pullRequests?: ManifestEntryShape[] };
  const candidateEntries = Array.isArray(manifest?.pullRequests) ? manifest.pullRequests : [];

  const parsed = candidateEntries.filter((entry: ManifestEntryShape) => {
    const result = validateBenchmarkManifestEntry({
      owner: entry?.owner,
      repository: entry?.repository,
      pullNumber: entry?.pullNumber,
      category: entry?.category,
      humanPriority: entry?.humanPriority,
      humanDecision: entry?.humanDecision,
      reviewerNotes: entry?.reviewerNotes,
      humanChangeUnits: entry?.humanChangeUnits,
    });
    return result.valid;
  });

  const sessionResult = await getAuthenticatedGitHubIntegration();
  const benchmarkResult = sessionResult.ok ? sessionResult : await getBenchmarkGitHubIntegration();
  const integrationResult = benchmarkResult.ok ? benchmarkResult : await getPublicGitHubIntegration();

  if (!integrationResult.ok) {
    throw new Error(`GitHub access unavailable: ${integrationResult.reason}`);
  }

  const records: ReturnType<typeof buildRealBenchmarkRecord>[] = [];
  for (const entry of parsed) {
    try {
      const pullRequest = await getPullRequest(integrationResult.integration, entry.owner as string, entry.repository as string, entry.pullNumber as number);
      const filesResult = await getPullRequestFiles(integrationResult.integration, entry.owner as string, entry.repository as string, entry.pullNumber as number);
      const context = buildPullRequestAnalysisContext(pullRequest, filesResult);
      const record = buildRealBenchmarkRecord(context, entry as BenchmarkManifestEntry);
      records.push(record);
      console.log(JSON.stringify({
        repository: `${entry.owner}/${entry.repository}`,
        pullNumber: entry.pullNumber,
        title: pullRequest.title,
        surfaceDecision: record.surfaceDecision,
        humanDecision: record.humanDecision,
        changedFiles: record.changedFiles,
        changedLines: record.changedLines,
        surfacedUnits: record.topSurfacedUnits.length,
        missedUnits: record.missedUnits.length,
        overPromotedUnits: record.overPromotedUnits.length,
        agreement: record.surfaceDecision === record.humanDecision ? "exact" : "mismatch",
      }));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      console.log(JSON.stringify({
        repository: `${entry.owner}/${entry.repository}`,
        pullNumber: entry.pullNumber,
        status: "unavailable",
        reason: message,
      }));
    }
  }

  const report = calculateRealBenchmarkMetrics(records);
  console.log(JSON.stringify({
    processed: records.length,
    report,
  }, null, 2));
}

void main();
