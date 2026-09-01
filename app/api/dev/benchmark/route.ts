import { NextResponse } from "next/server";
import {
  getAuthenticatedGitHubIntegration,
  getBenchmarkGitHubIntegration,
  getPublicGitHubIntegration,
  GitHubApiError,
} from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import {
  buildRealBenchmarkRecord,
  calculateRealBenchmarkMetrics,
  type BenchmarkCategory,
  type BenchmarkHumanChangeUnitLabel,
  type BenchmarkManifestEntry,
  validateBenchmarkManifestEntry,
} from "@/lib/analysis/benchmark";
import type { ReviewDecisionLevel } from "@/lib/analysis/review-decision";

type BenchmarkRequest = {
  pullRequests?: BenchmarkManifestEntry[];
};

function invalidRequest(message: string) {
  return NextResponse.json({ error: "invalid_request", message }, { status: 400 });
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidRequest("Request body must be valid JSON");
  }

  if (!body || typeof body !== "object") {
    return invalidRequest("A benchmark request object is required");
  }

  const requestBody = body as Record<string, unknown>;
  const pullRequests = Array.isArray(requestBody.pullRequests) ? requestBody.pullRequests : [];
  const parsed: BenchmarkManifestEntry[] = [];

  for (const item of pullRequests) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const pullNumber = typeof candidate.pullNumber === "number" ? candidate.pullNumber : typeof candidate.number === "number" ? candidate.number : null;
    const category = typeof candidate.category === "string" ? candidate.category as BenchmarkCategory : undefined;
    const humanDecision = typeof candidate.humanDecision === "string" ? candidate.humanDecision as ReviewDecisionLevel : undefined;
    const humanPriority = typeof candidate.humanPriority === "string" ? candidate.humanPriority as BenchmarkManifestEntry["humanPriority"] : undefined;
    const reviewerNotes = typeof candidate.reviewerNotes === "string" ? candidate.reviewerNotes : undefined;
    const humanChangeUnits = Array.isArray(candidate.humanChangeUnits) ? candidate.humanChangeUnits as BenchmarkHumanChangeUnitLabel[] : undefined;
    const manifestEntry = validateBenchmarkManifestEntry({
      owner: typeof candidate.owner === "string" ? candidate.owner : undefined,
      repository: typeof candidate.repository === "string" ? candidate.repository : undefined,
      pullNumber: pullNumber ?? undefined,
      category,
      humanDecision,
      humanPriority,
      reviewerNotes,
      humanChangeUnits,
    });
    if (!manifestEntry.valid) continue;
    if (typeof candidate.owner !== "string" || typeof candidate.repository !== "string" || pullNumber === null || !category || !humanDecision) continue;
    parsed.push({ owner: candidate.owner, repository: candidate.repository, pullNumber, category, humanDecision, humanPriority, reviewerNotes, humanChangeUnits });
  }

  if (parsed.length === 0) {
    return invalidRequest("At least one valid manifest entry with category and humanDecision is required");
  }

  const authResult = await getAuthenticatedGitHubIntegration();
  const benchmarkResult = authResult.ok ? authResult : await getBenchmarkGitHubIntegration();
  const integrationResult = benchmarkResult.ok ? benchmarkResult : await getPublicGitHubIntegration();

  if (!integrationResult.ok) {
    const reason = integrationResult.reason;
    return NextResponse.json(
      {
        error:
          reason === "unauthenticated" || reason === "missing_token" ? "unauthenticated" : "github_integration_unavailable",
        reason,
      },
      { status: reason === "unauthenticated" ? 401 : 403 },
    );
  }

  try {
    const results = [];
    for (const entry of parsed) {
        const { owner, repository, pullNumber } = entry;
        const pullRequest = await getPullRequest(integrationResult.integration, owner, repository, pullNumber);
        const filesResult = await getPullRequestFiles(integrationResult.integration, owner, repository, pullNumber);
        const context = buildPullRequestAnalysisContext(pullRequest, filesResult);
        results.push(buildRealBenchmarkRecord(context, entry));
    }

    return NextResponse.json({
      ok: true,
      results,
      report: calculateRealBenchmarkMetrics(results),
      notes: [
        "Baseline deterministic benchmark run. Human labels are operator-supplied and never influence Surface decisions.",
        "No benchmark result is persisted to production application tables.",
      ],
    }, { status: 200 });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      if (error.isRateLimited || error.status === 429) {
        return NextResponse.json({
          error: "github_rate_limited",
          status: error.status,
          message: error.message,
          retry: error.retryAfterSeconds ? { afterSeconds: error.retryAfterSeconds } : undefined,
        }, { status: 403 });
      }

      if (integrationResult.integration.authMode === "public" && (error.status === 401 || error.status === 403 || error.status === 404)) {
        return NextResponse.json({
          error: "PRIVATE_REPOSITORY_REQUIRES_AUTHENTICATION",
          status: error.status,
          message: "This repository is not publicly accessible. Authenticate with a valid GitHub token or use a public repository.",
          retry: error.retryAfterSeconds ? { afterSeconds: error.retryAfterSeconds } : undefined,
        }, { status: 403 });
      }

      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      return NextResponse.json({ error: status === 404 ? "pull_request_not_found" : "github_request_failed", status, message: error.message }, { status });
    }

    return NextResponse.json({ error: "benchmark_pipeline_failed", message: error instanceof Error ? error.message : "Unknown benchmark error" }, { status: 502 });
  }
}
