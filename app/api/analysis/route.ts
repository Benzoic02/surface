import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequest } from "@/lib/analysis/service";
import { saveAnalysisResult } from "@/lib/analysis/repository";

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
    const pullRequest = await getPullRequest(
      integrationResult.integration,
      input.owner,
      input.repository,
      input.number,
    );
    const files = await getPullRequestFiles(
      integrationResult.integration,
      input.owner,
      input.repository,
      input.number,
    );
    const context = buildPullRequestAnalysisContext(pullRequest, files);

    if (!context.completeness.complete) {
      return NextResponse.json(
        { error: "incomplete_context", context: context.completeness },
        { status: 422 },
      );
    }

    const analysisResult = await analyzePullRequest(context);
    if (!analysisResult.ok) {
      const status = analysisResult.error.code === "missing_configuration" ? 503 : 502;
      return NextResponse.json(
        { error: analysisResult.error.code, message: analysisResult.error.message },
        { status },
      );
    }

    const changedFiles = Array.isArray(context.changedFiles) ? context.changedFiles : Array.isArray(files.files) ? files.files : [];
    const persisted = await saveAnalysisResult({
      userId: integrationResult.integration.userId,
      pullRequest,
      result: analysisResult.analysis,
      files: changedFiles.map((file) => ({
        path: file.path,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        changes: file.changes,
        patch: file.patch,
        previousFilename: file.previousFilename,
        isBinary: file.isBinary,
        patchAvailable: !("patchOmitted" in file && Boolean(file.patchOmitted)),
        patchTruncated: "patchTruncated" in file && Boolean(file.patchTruncated),
      })),
    });

    if (!persisted.ok) {
      return NextResponse.json(
        { error: "analysis_persistence_failed", message: persisted.error },
        { status: 502 },
      );
    }

    return NextResponse.json(analysisResult.analysis, { status: 200 });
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