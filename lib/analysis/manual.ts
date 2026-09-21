import { GitHubApiError, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getPullRequestAnalysisContext, type PullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequestIntelligence, type CanonicalAssessmentResult } from "@/lib/analysis/pipeline";
import { createAnalysisTraceId, logAnalysisEvent } from "@/lib/analysis/trace";

export type AnalysisErrorCategory =
  | "GITHUB_AUTHENTICATION_FAILED"
  | "GITHUB_PERMISSION_DENIED"
  | "GITHUB_PR_NOT_FOUND"
  | "GITHUB_CONTEXT_FAILED"
  | "ANALYSIS_CONTEXT_INVALID"
  | "DETERMINISTIC_ANALYSIS_FAILED"
  | "AI_PROVIDER_ERROR"
  | "PERSISTENCE_FAILED"
  | "ANALYSIS_FAILED";

export type AnalysisStage =
  | "github.context"
  | "analysis.context"
  | "deterministic.analysis"
  | "evidence"
  | "review-decision"
  | "ai.reasoning"
  | "analysis.persistence"
  | "analysis";

export type ManualAnalysisResult =
  | { ok: true; analysis: CanonicalAssessmentResult; traceId: string }
  | { ok: false; category: AnalysisErrorCategory; message: string; traceId: string; stage: AnalysisStage };

type ManualAnalysisInput = {
  integration: AuthenticatedGitHubIntegration;
  userId: string;
  owner: string;
  repository: string;
  number: number;
  traceId?: string;
};

function contextIsValid(context: PullRequestAnalysisContext, owner: string, repository: string, number: number) {
  return context.completeness.complete
    && context.pullRequest.number === number
    && context.repository.owner === owner
    && context.repository.name === repository
    && context.changedFiles.length === context.pullRequest.changedFiles
    && context.changedFiles.length > 0
    && context.changedFiles.every((file) => typeof file.path === "string" && file.path.length > 0);
}

function failure(
  traceId: string,
  stage: AnalysisStage,
  category: AnalysisErrorCategory,
  message: string,
): ManualAnalysisResult {
  return { ok: false, category, message, traceId, stage };
}

function githubFailure(error: GitHubApiError): { category: AnalysisErrorCategory; message: string } {
  if (error.status === 401) return { category: "GITHUB_AUTHENTICATION_FAILED", message: "GitHub authentication failed." };
  if (error.status === 403) return { category: "GITHUB_PERMISSION_DENIED", message: "The GitHub App cannot access this repository or pull request." };
  if (error.status === 404) return { category: "GITHUB_PR_NOT_FOUND", message: "The requested pull request was not found." };
  return { category: "GITHUB_CONTEXT_FAILED", message: "GitHub pull request context could not be retrieved." };
}

export async function analyzeManualPullRequest(input: ManualAnalysisInput): Promise<ManualAnalysisResult> {
  const traceId = input.traceId ?? createAnalysisTraceId();
  const startedAt = Date.now();
  const safeContext = { traceId, owner: input.owner, repository: input.repository, pullNumber: input.number };
  logAnalysisEvent("analysis.start", safeContext);

  try {
    logAnalysisEvent("github.context.start", safeContext);
    const context = await getPullRequestAnalysisContext(input.integration, input.owner, input.repository, input.number);
    logAnalysisEvent("github.context.success", { ...safeContext, headSha: context.pullRequest.headSha, changedFiles: context.changedFiles.length, duration: Date.now() - startedAt });
    logAnalysisEvent("analysis.context.validated", { ...safeContext, headSha: context.pullRequest.headSha, duration: Date.now() - startedAt });

    if (!contextIsValid(context, input.owner, input.repository, input.number)) {
      logAnalysisEvent("analysis.context.failed", { ...safeContext, headSha: context.pullRequest.headSha, category: "ANALYSIS_CONTEXT_INVALID", duration: Date.now() - startedAt });
      return failure(traceId, "analysis.context", "ANALYSIS_CONTEXT_INVALID", "The GitHub pull request context is incomplete or inconsistent.");
    }

    const result = await analyzePullRequestIntelligence(input.integration, {
      userId: input.userId,
      repositoryOwner: input.owner,
      repositoryName: input.repository,
      pullRequestNumber: input.number,
      triggerType: "manual",
      useAdminDatabase: true,
      traceId,
      context,
    });

    if (!result.ok) {
      const category = result.error === "analysis_persistence_failed" ? "PERSISTENCE_FAILED" : "DETERMINISTIC_ANALYSIS_FAILED";
      const stage: AnalysisStage = result.error === "analysis_persistence_failed" ? "analysis.persistence" : "analysis";
      return failure(traceId, stage, category, result.message ?? "Surface could not complete the analysis.");
    }

    logAnalysisEvent("analysis.complete", { ...safeContext, headSha: context.pullRequest.headSha, duration: Date.now() - startedAt });
    return { ok: true, analysis: result.analysis, traceId };
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const mapped = githubFailure(error);
      logAnalysisEvent("github.context.failed", { ...safeContext, category: mapped.category, duration: Date.now() - startedAt });
      return failure(traceId, "github.context", mapped.category, mapped.message);
    }

    logAnalysisEvent("analysis.failed", { ...safeContext, category: "ANALYSIS_FAILED", duration: Date.now() - startedAt });
    return failure(traceId, "analysis", "ANALYSIS_FAILED", "Surface could not complete the analysis.");
  }
}