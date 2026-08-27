import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { evaluateBenchmarkPullRequest } from "@/lib/analysis/benchmark";

type BenchmarkRequest = {
  pullRequests?: Array<{ owner: string; repository: string; pullNumber: number }>;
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
  const parsed = pullRequests
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const candidate = item as Record<string, unknown>;
      const pullNumber = typeof candidate.pullNumber === "number" ? candidate.pullNumber : typeof candidate.number === "number" ? candidate.number : null;
      if (
        typeof candidate.owner !== "string" ||
        !/^[A-Za-z0-9_.-]+$/.test(candidate.owner) ||
        typeof candidate.repository !== "string" ||
        !/^[A-Za-z0-9_.-]+$/.test(candidate.repository) ||
        pullNumber === null ||
        !Number.isInteger(pullNumber) ||
        pullNumber < 1
      ) {
        return null;
      }
      return { owner: candidate.owner, repository: candidate.repository, pullNumber };
    })
    .filter((item): item is { owner: string; repository: string; pullNumber: number } => item !== null);

  if (parsed.length === 0) {
    return invalidRequest("At least one valid { owner, repository, pullNumber } entry is required");
  }

  const integrationResult = await getAuthenticatedGitHubIntegration();
  if (!integrationResult.ok) {
    return NextResponse.json(
      { error: integrationResult.reason === "unauthenticated" ? "unauthenticated" : "github_integration_unavailable" },
      { status: integrationResult.reason === "unauthenticated" ? 401 : 403 },
    );
  }

  try {
    const results = await Promise.all(
      parsed.map(async ({ owner, repository, pullNumber }) => {
        const pullRequest = await getPullRequest(integrationResult.integration, owner, repository, pullNumber);
        const filesResult = await getPullRequestFiles(integrationResult.integration, owner, repository, pullNumber);
        const context = buildPullRequestAnalysisContext(pullRequest, filesResult);
        return {
          repository: `${owner}/${repository}`,
          pullNumber,
          title: pullRequest.title,
          url: pullRequest.url,
          author: pullRequest.author,
          state: pullRequest.state,
          changedFileCount: context.changedFiles.length,
          additions: pullRequest.additions,
          deletions: pullRequest.deletions,
          assessment: evaluateBenchmarkPullRequest(context),
          humanReviewerExpectation: {
            expectedAttention: ["manual review required for the highest-risk changed file and any nearby hunk"],
            why: "This benchmark is a baseline human-review comparison and requires a human reviewer to set the expectation for the actual PR diff.",
          },
        };
      }),
    );

    return NextResponse.json({ ok: true, results, notes: ["Baseline benchmark run. Human reviewer comparison is manual and not inferred automatically."] }, { status: 200 });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      return NextResponse.json({ error: status === 404 ? "pull_request_not_found" : "github_request_failed" }, { status });
    }

    return NextResponse.json({ error: "benchmark_pipeline_failed", message: error instanceof Error ? error.message : "Unknown benchmark error" }, { status: 502 });
  }
}
