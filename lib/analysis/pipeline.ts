import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequest } from "@/lib/analysis/service";
import { saveAnalysisResult } from "@/lib/analysis/repository";
import { createAnalysisJob } from "@/lib/analysis/jobs";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import { GitHubApiError, type AuthenticatedGitHubIntegration } from "@/lib/github/service";

export type AnalyzePullRequestIntelligenceOptions = {
  userId: string;
  repositoryOwner: string;
  repositoryName: string;
  pullRequestNumber: number;
  triggerType?: "manual" | "pr_opened" | "pr_synchronized" | "pr_reopened" | "benchmark" | "reanalysis";
  headSha?: string | null;
  baseSha?: string | null;
};

export type AnalyzePullRequestIntelligenceSuccess = {
  ok: true;
  job: ReturnType<typeof createAnalysisJob>;
  analysis: SurfaceAnalysisResult;
  persisted: Awaited<ReturnType<typeof saveAnalysisResult>>;
};

export type AnalyzePullRequestIntelligenceFailure = {
  ok: false;
  error: string;
  status: number;
  message?: string;
  context?: unknown;
};

export type AnalyzePullRequestIntelligenceResult = AnalyzePullRequestIntelligenceSuccess | AnalyzePullRequestIntelligenceFailure;

export async function analyzePullRequestIntelligence(
  integration: AuthenticatedGitHubIntegration,
  options: AnalyzePullRequestIntelligenceOptions,
): Promise<AnalyzePullRequestIntelligenceResult> {
  const { userId, repositoryOwner, repositoryName, pullRequestNumber, triggerType = "manual", headSha, baseSha } = options;

  try {
    const pullRequest = await getPullRequest(integration, repositoryOwner, repositoryName, pullRequestNumber);
    const files = await getPullRequestFiles(integration, repositoryOwner, repositoryName, pullRequestNumber);
    const context = buildPullRequestAnalysisContext(pullRequest, files);

    if (!context.completeness.complete) {
      return { ok: false, error: "incomplete_context", status: 422, context: context.completeness };
    }

    const analysisResult = await analyzePullRequest(context);
    if (!analysisResult.ok) {
      return {
        ok: false,
        error: analysisResult.error.code,
        status: analysisResult.error.code === "missing_configuration" ? 503 : 502,
        message: analysisResult.error.message,
      };
    }

    const job = createAnalysisJob({
      user_id: userId,
      repository_id: `${repositoryOwner}/${repositoryName}`,
      pull_request_id: pullRequest.id,
      trigger_type: triggerType,
      status: "completed",
      head_sha: headSha ?? null,
      base_sha: baseSha ?? null,
    });

    const changedFiles = Array.isArray(context.changedFiles) ? context.changedFiles : [];
    const persisted = await saveAnalysisResult({
      userId,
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
      return { ok: false, error: "analysis_persistence_failed", status: 502, message: persisted.error };
    }

    return {
      ok: true,
      job,
      analysis: analysisResult.analysis,
      persisted,
    };
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      return {
        ok: false,
        error: status === 404 ? "pull_request_not_found" : "github_request_failed",
        status,
      };
    }

    return { ok: false, error: "analysis_context_unavailable", status: 502 };
  }
}
