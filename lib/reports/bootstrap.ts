import "server-only";

import { githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { syncRepository, syncPullRequest } from "@/lib/persistence/sync";
import { claimMonitoredPullRequest } from "@/lib/billing/entitlements";
import { queueAnalysisForPullRequest } from "@/lib/analysis/worker";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import { getRepositories } from "@/lib/repositories/service";
import type { SurfaceRepository } from "@/lib/github/types";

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
  head?: { sha?: string | null } | null;
};

export type LatestPullRequestReference = {
  repositoryId: string;
  owner: string;
  repository: string;
  pullNumber: number;
  headSha: string | null;
  createdAt: string;
  updatedAt: string;
};

export async function getLatestRelevantPullRequest(
  integration: AuthenticatedGitHubIntegration,
  repositoryScope?: SurfaceRepository | null,
): Promise<LatestPullRequestReference | null> {
  const repositories = repositoryScope ? [repositoryScope] : await getRepositories(integration);
  const candidates = await Promise.all(repositories.map(async (repository) => {
    const items = await githubJson<GitHubPullRequestListItem[]>(
      integration,
      `https://api.github.com/repos/${encodeURIComponent(repository.owner)}/${encodeURIComponent(repository.name)}/pulls?state=open&sort=created&direction=desc&per_page=1`,
    );

    if (!Array.isArray(items) || items.length === 0) return null;
    const item = items[0];
    return {
      repositoryId: repository.id,
      owner: repository.owner,
      repository: repository.name,
      pullNumber: item.number,
      headSha: item.head?.sha ?? null,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    } satisfies LatestPullRequestReference;
  }));

  return candidates
    .filter((candidate): candidate is LatestPullRequestReference => candidate !== null)
    .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())[0] ?? null;
}

export type LatestPullRequestBootstrapResult = {
  reference: LatestPullRequestReference;
  pullRequest: Awaited<ReturnType<typeof getPullRequest>>;
  status: "queued" | "running" | "completed" | "failed" | "stale";
  jobId: string;
};

export async function bootstrapLatestRelevantPullRequest(
  integration: AuthenticatedGitHubIntegration,
  repositoryScope?: SurfaceRepository | null,
): Promise<LatestPullRequestBootstrapResult | null> {
  const reference = await getLatestRelevantPullRequest(integration, repositoryScope);
  if (!reference) return null;

  const details = await getPullRequest(integration, reference.owner, reference.repository, reference.pullNumber);
  const files = await getPullRequestFiles(integration, reference.owner, reference.repository, reference.pullNumber);
  const repository = repositoryScope ?? {
    id: reference.repositoryId,
    owner: reference.owner,
    name: reference.repository,
    fullName: details.repositoryFullName,
    description: null,
    isPrivate: false,
    defaultBranch: details.baseBranch,
    url: `https://github.com/${details.repositoryFullName}`,
    updatedAt: details.updatedAt,
    openIssuesCount: 0,
    language: null,
  } satisfies SurfaceRepository;
  const persistedRepository = await syncRepository(integration.userId, repository);
  const persistedPullRequest = await syncPullRequest(integration.userId, details, persistedRepository.id, files.files);

  const existingAnalysis = await getLatestAnalysisForPullRequest({
    userId: integration.userId,
    repositoryFullName: details.repositoryFullName,
    pullRequestNumber: details.number,
  });
  if (existingAnalysis) {
    return { reference, pullRequest: details, status: "completed", jobId: "" };
  }

  const monitoring = await claimMonitoredPullRequest({
    userId: integration.userId,
    repositoryFullName: details.repositoryFullName,
    pullRequestNumber: details.number,
  });
  if (!monitoring.ok) {
    throw new Error(monitoring.reason === "limit_reached" ? "PR monitoring limit reached" : "Billing unavailable");
  }

  const job = await queueAnalysisForPullRequest({
    userId: integration.userId,
    repositoryId: persistedRepository.id,
    pullRequestId: persistedPullRequest.id,
    headSha: details.headSha ?? "",
    baseSha: details.baseSha,
    triggerType: "pr_opened",
  });

  return { reference, pullRequest: details, status: job.status === "cancelled" ? "failed" : job.status, jobId: job.id };
}
