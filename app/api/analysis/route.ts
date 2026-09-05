import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";
import { claimMonitoredPullRequest } from "@/lib/billing/entitlements";

type AnalysisRequest = {
  owner: string;
  repository: string;
  number: number;
};

function invalidRequest(message: string) {
  return NextResponse.json({ error: "invalid_request", message }, { status: 400 });
}

function parseRequest(body: unknown): AnalysisRequest | null {
  if (!body || typeof body !== "object") return null;
  const request = body as Record<string, unknown>;
  if (
    typeof request.owner !== "string" ||
    !/^[A-Za-z0-9_.-]+$/.test(request.owner) ||
    typeof request.repository !== "string" ||
    !/^[A-Za-z0-9_.-]+$/.test(request.repository) ||
    typeof request.number !== "number" ||
    !Number.isInteger(request.number) ||
    request.number < 1
  ) {
    return null;
  }

  return { owner: request.owner, repository: request.repository, number: request.number };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidRequest("Request body must be valid JSON");
  }

  const input = parseRequest(body);
  if (!input) {
    return invalidRequest("owner, repository, and a positive PR number are required");
  }

  const integrationResult = await getAuthenticatedGitHubIntegration();
  if (!integrationResult.ok) {
    return NextResponse.json(
      { error: integrationResult.reason === "unauthenticated" ? "unauthenticated" : "github_integration_unavailable" },
      { status: integrationResult.reason === "unauthenticated" ? 401 : 403 },
    );
  }

  try {
    const monitoring = await claimMonitoredPullRequest({
      userId: integrationResult.integration.userId,
      repositoryFullName: `${input.owner}/${input.repository}`,
      pullRequestNumber: input.number,
    });
    if (!monitoring.ok) {
      return NextResponse.json(
        { error: monitoring.reason, message: "You've reached your included PR monitoring limit for this month. Existing monitored PRs will continue receiving updates. Upgrade to monitor new pull requests." },
        { status: monitoring.reason === "limit_reached" ? 403 : 503 },
      );
    }

    const pipelineResult = await analyzePullRequestIntelligence(integrationResult.integration, {
      userId: integrationResult.integration.userId,
      repositoryOwner: input.owner,
      repositoryName: input.repository,
      pullRequestNumber: input.number,
      triggerType: "manual",
    });

    if (!pipelineResult.ok) {
      if (pipelineResult.error === "incomplete_context") {
        return NextResponse.json(
          { error: "incomplete_context", context: pipelineResult.context },
          { status: pipelineResult.status },
        );
      }

      if (pipelineResult.error === "github_request_failed" || pipelineResult.error === "pull_request_not_found") {
        return NextResponse.json({ error: pipelineResult.error }, { status: pipelineResult.status });
      }

      if (pipelineResult.message) {
        return NextResponse.json(
          { error: pipelineResult.error, message: pipelineResult.message },
          { status: pipelineResult.status },
        );
      }

      return NextResponse.json({ error: pipelineResult.error }, { status: pipelineResult.status });
    }

    return NextResponse.json(pipelineResult.analysis, { status: 200 });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      return NextResponse.json(
        { error: status === 404 ? "pull_request_not_found" : "github_request_failed" },
        { status },
      );
    }

    return NextResponse.json({ error: "analysis_context_unavailable" }, { status: 502 });
  }
}