import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { buildSurfaceAttentionResult, formatAttentionReport } from "@/lib/analysis/attention-engine";
import { buildReviewDecision } from "@/lib/analysis/review-decision";
import { buildAttentionReasoningContext, GeminiReasoningProvider, reasonAboutAttention } from "@/lib/analysis/reasoning";

type IntelligenceReportRequest = {
  owner: string;
  repository: string;
  pullNumber: number;
};

function invalidRequest(message: string) {
  return NextResponse.json({ error: "invalid_request", message }, { status: 400 });
}

function parseRequest(body: unknown): IntelligenceReportRequest | null {
  if (!body || typeof body !== "object") return null;
  const request = body as Record<string, unknown>;
  const pullNumber = typeof request.pullNumber === "number" ? request.pullNumber : typeof request.number === "number" ? request.number : null;

  if (
    typeof request.owner !== "string" ||
    !/^[A-Za-z0-9_.-]+$/.test(request.owner) ||
    typeof request.repository !== "string" ||
    !/^[A-Za-z0-9_.-]+$/.test(request.repository) ||
    pullNumber === null ||
    !Number.isInteger(pullNumber) ||
    pullNumber < 1
  ) {
    return null;
  }

  return { owner: request.owner, repository: request.repository, pullNumber };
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

  const input = parseRequest(body);
  if (!input) {
    return invalidRequest("owner, repository, and a positive pullNumber are required");
  }

  const startedAt = Date.now();
  const trace: Array<{ step: string; status: "started" | "completed" | "failed"; ms: number; detail?: string }> = [];

  try {
    const integrationResult = await getAuthenticatedGitHubIntegration({
      requireInstallation: true,
      repositoryFullName: `${input.owner}/${input.repository}`,
    });
    if (!integrationResult.ok) {
      return NextResponse.json(
        { error: integrationResult.reason === "unauthenticated" ? "unauthenticated" : "github_integration_unavailable" },
        { status: integrationResult.reason === "unauthenticated" ? 401 : 403 },
      );
    }

    const githubStart = Date.now();
    const pullRequest = await getPullRequest(
      integrationResult.integration,
      input.owner,
      input.repository,
      input.pullNumber,
    );
    const filesResult = await getPullRequestFiles(
      integrationResult.integration,
      input.owner,
      input.repository,
      input.pullNumber,
    );
    trace.push({ step: "github_fetch", status: "completed", ms: Date.now() - githubStart, detail: "Fetched PR metadata and changed files." });

    const contextStart = Date.now();
    const context = buildPullRequestAnalysisContext(pullRequest, filesResult);
    trace.push({ step: "analysis_context", status: "completed", ms: Date.now() - contextStart, detail: context.completeness.complete ? "Complete PR context assembled." : "PR context is incomplete; deterministic attention may be partial." });

    if (!context.completeness.complete) {
      return NextResponse.json(
        {
          ok: false,
          error: "incomplete_context",
          context: context.completeness,
          pipeline: { status: "incomplete", trace },
        },
        { status: 422 },
      );
    }

    const deterministicStart = Date.now();
    const assessment = buildSurfaceAttentionResult(context);
    const deterministicReport = formatAttentionReport(assessment);
    trace.push({ step: "deterministic_attention", status: "completed", ms: Date.now() - deterministicStart, detail: `Deterministic score ${assessment.overallAttentionScore} / ${assessment.overallPriority}.` });

    const reasoningStart = Date.now();
    const reasoningContext = buildAttentionReasoningContext(assessment);
    const reasoningResult = await reasonAboutAttention(assessment, new GeminiReasoningProvider());
    const reviewDecision = buildReviewDecision(assessment);
    trace.push({ step: "ai_reasoning", status: "completed", ms: Date.now() - reasoningStart, detail: `AI reasoning produced ${reasoningResult.findings.length} findings.` });

    trace.push({ step: "response_format", status: "completed", ms: Date.now() - reasoningStart, detail: "Structured pipeline output assembled." });

    return NextResponse.json({
      ok: true,
      request: {
        owner: input.owner,
        repository: input.repository,
        pullNumber: input.pullNumber,
      },
      pullRequest: {
        id: pullRequest.id,
        number: pullRequest.number,
        title: pullRequest.title,
        repositoryFullName: pullRequest.repositoryFullName,
        state: pullRequest.state,
        url: pullRequest.url,
      },
      deterministic: {
        assessment,
        report: deterministicReport,
        reasoningContext,
        reviewDecision,
      },
      reasoning: {
        provider: "gemini",
        result: reasoningResult,
        context: reasoningContext,
      },
      pipeline: {
        status: "completed",
        trace,
        timings: {
          totalMs: Date.now() - startedAt,
          githubMs: trace.find((step) => step.step === "github_fetch")?.ms ?? 0,
          deterministicMs: trace.find((step) => step.step === "deterministic_attention")?.ms ?? 0,
          reasoningMs: trace.find((step) => step.step === "ai_reasoning")?.ms ?? 0,
        },
      },
    }, { status: 200 });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      return NextResponse.json(
        {
          ok: false,
          error: status === 404 ? "pull_request_not_found" : "github_request_failed",
          message: error instanceof Error ? error.message : "GitHub request failed",
          pipeline: { status: "failed", trace },
        },
        { status },
      );
    }

    return NextResponse.json(
      {
        ok: false,
        error: "intelligence_pipeline_failed",
        message: error instanceof Error ? error.message : "Unknown pipeline error",
        pipeline: { status: "failed", trace },
      },
      { status: 502 },
    );
  }
}
