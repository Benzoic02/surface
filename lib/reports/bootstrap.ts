import "server-only";

import { getCurrentGitHubUser, githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { syncRepository, syncPullRequest } from "@/lib/persistence/sync";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";
import { claimMonitoredPullRequest } from "@/lib/billing/entitlements";
import { getAnalysisJobByIdempotencyKey } from "@/lib/analysis/analysis-jobs-repository";
import { getRepositories } from "@/lib/repositories/service";
import type { SurfacePullRequest, SurfaceRepository } from "@/lib/github/types";

type GitHubPullRequestListItem = {
  id: number;
  number: number;
  title: string;
  state: "open" | "closed";
  draft?: boolean;
  user?: { login?: string | null } | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  html_url: string;
  labels: Array<{ name: string }>;
};

export async function resolveSurfaceRepository(
  integration: AuthenticatedGitHubIntegration,
): Promise<SurfaceRepository | null> {
  const repositories = await getRepositories(integration);
  const surfaceRepositories = repositories
    .filter((repository) => repository.name.toLowerCase() === "surface")
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());

  if (surfaceRepositories.length === 0) {
    return null;
  }

  let currentLogin: string | null = null;
  try {
    currentLogin = (await getCurrentGitHubUser(integration)).login?.toLowerCase() ?? null;
  } catch {
    currentLogin = null;
  }

  if (currentLogin) {
    const preferred = surfaceRepositories.find((repository) => {
      const ownerMatches = repository.owner.toLowerCase() === currentLogin;
      const exactRepositoryMatch = repository.fullName.toLowerCase() === `${currentLogin}/surface`;
      return ownerMatches || exactRepositoryMatch;
    });

    if (preferred) {
      return preferred;
    }
  }

  return surfaceRepositories[0];
}

export async function selectRecentSurfacePullRequests(
  integration: AuthenticatedGitHubIntegration,
  repository: SurfaceRepository,
  limit = 3,
): Promise<SurfacePullRequest[]> {
  const items = await githubJson<GitHubPullRequestListItem[]>(
    integration,
    `https://api.github.com/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/pulls?state=all&sort=updated&direction=desc&per_page=${limit}`,
  );

  if (!Array.isArray(items)) {
    throw new Error("GitHub returned an invalid pull request listing response");
  }

  const sorted = [...items].sort(
    (left, right) => new Date(right.updated_at).getTime() - new Date(left.updated_at).getTime(),
  );

  return sorted.slice(0, limit).map((item) => ({
    id: String(item.id),
    number: item.number,
    title: item.title,
    repositoryOwner: repository.owner,
    repositoryName: repository.name,
    repositoryFullName: repository.fullName,
    author: item.user?.login ?? null,
    state: item.state,
    isDraft: Boolean(item.draft),
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    closedAt: item.closed_at,
    url: item.html_url,
    labels: Array.isArray(item.labels) ? item.labels.map((label) => label.name) : [],
  }));
}

export type RecentSurfaceBootstrapResult = {
  repository: SurfaceRepository;
  requestedCount: number;
  completedCount: number;
  pullRequests: Array<{
    number: number;
    title: string;
    status: "completed" | "queued" | "running" | "failed";
    headSha: string | null;
    error?: string;
    analysisId?: string;
  }>;
};

export async function bootstrapRecentSurfacePullRequests(
  integration: AuthenticatedGitHubIntegration,
  repository: SurfaceRepository,
  limit = 3,
): Promise<RecentSurfaceBootstrapResult> {
  const recentPullRequests = await selectRecentSurfacePullRequests(integration, repository, limit);
  const persistedRepository = await syncRepository(integration.userId, repository);

  const results = await Promise.allSettled(
    recentPullRequests.map(async (pullRequest) => {
      const details = await getPullRequest(
        integration,
        repository.owner,
        repository.name,
        pullRequest.number,
      );
      const files = await getPullRequestFiles(
        integration,
        repository.owner,
        repository.name,
        details.number,
      );

      const persistedPullRequest = await syncPullRequest(integration.userId, details, persistedRepository.id, files.files);

      const existingJob = await getAnalysisJobByIdempotencyKey({
        userId: integration.userId,
        repositoryId: persistedRepository.id,
        pullRequestId: persistedPullRequest.id,
        headSha: details.headSha ?? "",
        analysisVersion: "v1",
        triggerType: "manual",
      });

      if (existingJob && (existingJob.status === "queued" || existingJob.status === "running" || existingJob.status === "completed" || existingJob.status === "failed" || existingJob.status === "stale")) {
        return {
          number: details.number,
          title: details.title,
          status: existingJob.status === "completed" ? "completed" as const : existingJob.status === "failed" ? "failed" as const : "queued" as const,
          headSha: details.headSha ?? null,
          analysisId: existingJob.analysis_run_id ?? undefined,
        };
      }

      const monitoring = await claimMonitoredPullRequest({
        userId: integration.userId,
        repositoryFullName: `${repository.owner}/${repository.name}`,
        pullRequestNumber: details.number,
      });
      if (!monitoring.ok) {
        return {
          number: details.number,
          title: details.title,
          status: "failed" as const,
          headSha: details.headSha ?? null,
          error: monitoring.reason === "limit_reached" ? "PR monitoring limit reached" : "Billing unavailable",
        };
      }

      const pipelineResult = await analyzePullRequestIntelligence(integration, {
        userId: integration.userId,
        repositoryOwner: repository.owner,
        repositoryName: repository.name,
        pullRequestNumber: details.number,
        triggerType: "manual",
        headSha: details.headSha ?? null,
        baseSha: details.baseSha ?? null,
      });

      if (!pipelineResult.ok) {
        return {
          number: details.number,
          title: details.title,
          status: "failed" as const,
          headSha: details.headSha ?? null,
          error: pipelineResult.message ?? pipelineResult.error,
        };
      }

      return {
        number: details.number,
        title: details.title,
        status: "completed" as const,
        headSha: details.headSha ?? null,
        analysisId: pipelineResult.persisted.ok ? pipelineResult.persisted.analysisId : undefined,
      };
    }),
  );

  const pullRequests = results.map((result, index) => {
    if (result.status === "fulfilled") {
      return result.value;
    }

    const pullRequest = recentPullRequests[index];
    return {
      number: pullRequest?.number ?? 0,
      title: pullRequest?.title ?? "Unknown pull request",
      status: "failed" as const,
      headSha: pullRequest ? null : null,
      error: result.reason instanceof Error ? result.reason.message : "Unknown bootstrap error",
    };
  });

  return {
    repository: {
      ...repository,
      id: persistedRepository.id,
    },
    requestedCount: recentPullRequests.length,
    completedCount: pullRequests.filter((entry) => entry.status === "completed").length,
    pullRequests,
  };
}
