import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { analyzeManualPullRequest } from "@/lib/analysis/manual";
import { createAnalysisTraceId } from "@/lib/analysis/trace";

type AnalysisRequest = {
  owner: string;
  repository: string;
  number: number;
};

function parseRequest(body: unknown): AnalysisRequest | null {
  if (!body || typeof body !== "object") return null;
  const request = body as Record<string, unknown>;
  if (
    typeof request.owner !== "string" || !/^[A-Za-z0-9_.-]+$/.test(request.owner) ||
    typeof request.repository !== "string" || !/^[A-Za-z0-9_.-]+$/.test(request.repository) ||
    typeof request.number !== "number" || !Number.isInteger(request.number) || request.number < 1
  ) return null;

  return { owner: request.owner, repository: request.repository, number: request.number };
}

export async function POST(request: Request) {
  const traceId = createAnalysisTraceId();
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, category: "ANALYSIS_CONTEXT_INVALID", message: "Request body must be valid JSON.", traceId, stage: "analysis.context" }, { status: 400 });
  }

  const input = parseRequest(body);
  if (!input) {
    return NextResponse.json({ ok: false, category: "ANALYSIS_CONTEXT_INVALID", message: "owner, repository, and a positive PR number are required.", traceId, stage: "analysis.context" }, { status: 400 });
  }

  let integrationResult: Awaited<ReturnType<typeof getAuthenticatedGitHubIntegration>>;
  try {
    integrationResult = await getAuthenticatedGitHubIntegration({
      requireInstallation: true,
      repositoryFullName: `${input.owner}/${input.repository}`,
    });
  } catch {
    return NextResponse.json({ ok: false, category: "GITHUB_CONTEXT_FAILED", message: "GitHub authentication could not be initialized.", traceId, stage: "github.context" }, { status: 502 });
  }
  if (!integrationResult.ok) {
    const unauthenticated = integrationResult.reason === "unauthenticated";
    const contextFailed = integrationResult.reason === "installation_unavailable" || integrationResult.reason === "installation_token_unavailable";
    return NextResponse.json({
      ok: false,
      category: unauthenticated ? "GITHUB_AUTHENTICATION_FAILED" : contextFailed ? "GITHUB_CONTEXT_FAILED" : "GITHUB_PERMISSION_DENIED",
      message: unauthenticated ? "Authentication is required." : integrationResult.reason === "installation_token_unavailable" ? "The GitHub App installation token could not be created." : integrationResult.reason === "installation_unavailable" ? "The GitHub installation lookup failed." : "A GitHub installation with access to this repository is required.",
      traceId,
      stage: "github.context",
    }, { status: unauthenticated ? 401 : contextFailed ? 502 : 403 });
  }

  const result = await analyzeManualPullRequest({
    integration: integrationResult.integration,
    userId: integrationResult.integration.userId,
    owner: input.owner,
    repository: input.repository,
    number: input.number,
    traceId,
  });

  if (!result.ok) {
    const status = result.category === "GITHUB_AUTHENTICATION_FAILED" ? 401
      : result.category === "GITHUB_PERMISSION_DENIED" ? 403
        : result.category === "GITHUB_PR_NOT_FOUND" ? 404
          : result.category === "ANALYSIS_CONTEXT_INVALID" ? 422
            : result.category === "PERSISTENCE_FAILED" ? 502
              : 500;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json(result, { status: 200 });
}
