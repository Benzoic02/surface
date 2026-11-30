import { getLatestAnalysisForPullRequest, getPullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";
import { buildAssessmentView } from "@/lib/analysis/frontend-contract";

const VALID_REPO_SEGMENT = /^[A-Za-z0-9_.-]+$/;

export type ReportPageData = {
  pullRequest: Awaited<ReturnType<typeof getPullRequest>>;
  changedFiles: Awaited<ReturnType<typeof getPullRequestFiles>>["files"];
  context: ReturnType<typeof buildPullRequestAnalysisContext>;
  analysis: Awaited<ReturnType<typeof getLatestAnalysisForPullRequest>>;
  lifecycle: Awaited<ReturnType<typeof getPullRequestAnalysisLifecycle>>;
  assessment: ReturnType<typeof buildAssessmentView>;
};

export type ReportPageLoadResult =
  | { ok: true; data: ReportPageData }
  | { ok: false; status: 400 | 401 | 403 | 404 | 502; error: string };

export async function loadReportPageData({
  owner,
  repository,
  pullNumber,
}: {
  owner: string;
  repository: string;
  pullNumber: string | number;
}): Promise<ReportPageLoadResult> {
  const normalizedOwner = String(owner).trim();
  const normalizedRepository = String(repository).trim();
  const normalizedNumber = Number(pullNumber);

  if (
    !VALID_REPO_SEGMENT.test(normalizedOwner) ||
    !VALID_REPO_SEGMENT.test(normalizedRepository) ||
    !Number.isInteger(normalizedNumber) ||
    normalizedNumber < 1
  ) {
    return { ok: false, status: 400, error: "invalid_report_route" };
  }

  const integrationResult = await getAuthenticatedGitHubIntegration({
    requireInstallation: true,
    repositoryFullName: `${normalizedOwner}/${normalizedRepository}`,
  });
  if (!integrationResult.ok) {
    const authenticationFailure = integrationResult.reason === "unauthenticated" || integrationResult.reason === "no_token";
    return {
      ok: false,
      status: authenticationFailure ? 401 : 403,
      error: authenticationFailure ? "unauthenticated" : "github_integration_unavailable",
    };
  }

  try {
    const pullRequest = await getPullRequest(
      integrationResult.integration,
      normalizedOwner,
      normalizedRepository,
      normalizedNumber,
    );
    const files = await getPullRequestFiles(
      integrationResult.integration,
      normalizedOwner,
      normalizedRepository,
      normalizedNumber,
    );
    try {
      const repository = await syncRepository(integrationResult.integration.userId, {
        id: String(pullRequest.githubRepositoryId),
        owner: pullRequest.repositoryOwner,
        name: pullRequest.repositoryName,
        fullName: pullRequest.repositoryFullName,
        description: null,
        isPrivate: false,
        defaultBranch: pullRequest.baseBranch,
        url: `https://github.com/${pullRequest.repositoryFullName}`,
        updatedAt: pullRequest.updatedAt,
        openIssuesCount: 0,
        language: null,
      });
      await syncPullRequest(integrationResult.integration.userId, pullRequest, repository.id, files.files);
    } catch (error) {
      console.warn("Surface report synchronization failed", {
        userId: integrationResult.integration.userId,
        pullRequest: `${pullRequest.repositoryFullName}#${pullRequest.number}`,
        error: error instanceof Error ? error.message : "unknown_error",
      });
    }
    const context = buildPullRequestAnalysisContext(pullRequest, files);
    const analysis = await getLatestAnalysisForPullRequest({
      userId: integrationResult.integration.userId,
      repositoryFullName: pullRequest.repositoryFullName,
      pullRequestNumber: pullRequest.number,
    });
    const lifecycle = await getPullRequestAnalysisLifecycle({
      userId: integrationResult.integration.userId,
      repositoryFullName: pullRequest.repositoryFullName,
      pullRequestNumber: pullRequest.number,
    });
    const assessment = buildAssessmentView(analysis, {
      status: lifecycle.latestStatus,
      analyzedAt: analysis?.analyzedAt ?? null,
      id: analysis?.pullRequest.id ?? null,
      headSha: pullRequest.headSha ?? null,
      stale: lifecycle.latestStatus === "stale",
      current: lifecycle.latestStatus !== "stale" && lifecycle.latestStatus !== "failed",
    });

    return {
      ok: true,
      data: {
        pullRequest,
        changedFiles: files.files,
        context,
        analysis,
        lifecycle,
        assessment,
      },
    };
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 ? error.status : error.status === 404 ? 404 : 502;
      return {
        ok: false,
        status,
        error: status === 404 ? "pull_request_not_found" : "github_request_failed",
      };
    }

    return {
      ok: false,
      status: 502,
      error: "analysis_context_unavailable",
    };
  }
}
