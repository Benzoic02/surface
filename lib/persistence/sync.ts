import "server-only";

import type { SurfaceChangedFile, SurfacePullRequest, SurfacePullRequestDetails, SurfaceRepository } from "@/lib/github/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { buildPullRequestFileRecord, buildRepositoryRecord } from "@/lib/analysis/storage";

export type PersistedRepository = { id: string; full_name: string };
export type PersistedPullRequest = { id: string };
type SyncFile = {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  changes: number;
  patch?: string | null;
  previousFilename?: string | null;
  isBinary?: boolean;
  patchAvailable?: boolean;
  patchTruncated?: boolean;
};

function parseGitHubRepositoryId(repositoryId: string) {
  if (!/^[1-9]\d*$/.test(repositoryId)) {
    throw new Error("GitHub repository ID must be a positive numeric ID");
  }

  const numericId = Number(repositoryId);
  if (!Number.isSafeInteger(numericId)) {
    throw new Error("GitHub repository ID must be a positive numeric ID");
  }

  return numericId;
}

function pullRequestRecord(userId: string, repositoryId: string, pullRequest: SurfacePullRequest | SurfacePullRequestDetails) {
  const details = pullRequest as SurfacePullRequestDetails;

  return {
    user_id: userId,
    repository_id: repositoryId,
    github_pr_id: Number(pullRequest.id),
    number: pullRequest.number,
    repository_owner: pullRequest.repositoryOwner,
    repository_name: pullRequest.repositoryName,
    repository_full_name: pullRequest.repositoryFullName,
    github_pr_number: pullRequest.number,
    title: pullRequest.title,
    body: "body" in pullRequest ? pullRequest.body : null,
    state: pullRequest.state,
    author_login: pullRequest.author,
    author_avatar_url: null,
    html_url: pullRequest.url,
    url: pullRequest.url,
    created_at_github: pullRequest.createdAt,
    updated_at_github: pullRequest.updatedAt,
    merged_at: "merged" in pullRequest && details.merged ? pullRequest.updatedAt : null,
    closed_at: pullRequest.closedAt,
    draft: pullRequest.isDraft,
    ...("headSha" in pullRequest ? { head_sha: details.headSha, base_sha: details.baseSha } : {}),
    metadata: "merged" in pullRequest ? {
      isDraft: pullRequest.isDraft,
      createdAt: pullRequest.createdAt,
      updatedAt: pullRequest.updatedAt,
      merged: pullRequest.merged,
      additions: pullRequest.additions,
      deletions: pullRequest.deletions,
      changedFiles: pullRequest.changedFiles,
    } : {},
  };
}

export async function syncRepository(userId: string, repository: SurfaceRepository, options?: { useAdmin?: boolean }): Promise<PersistedRepository> {
  const githubRepositoryId = parseGitHubRepositoryId(repository.id);
  const supabase = options?.useAdmin ? createAdminClient() : await createClient();
  const record = buildRepositoryRecord({
      userId,
      githubRepositoryId,
      owner: repository.owner,
      name: repository.name,
      fullName: repository.fullName,
      description: repository.description,
      isPrivate: repository.isPrivate,
      defaultBranch: repository.defaultBranch,
      htmlUrl: repository.url,
      openPrCount: repository.openIssuesCount,
      githubUpdatedAt: repository.updatedAt,
    });
  const existing = await supabase
    .from("repositories")
    .select("id, full_name")
    .eq("user_id", userId)
    .eq("full_name", repository.fullName)
    .maybeSingle();

  if (existing.error) {
    throw new Error("Repository lookup failed");
  }

  const query = existing.data
    ? supabase.from("repositories").update(record).eq("id", existing.data.id)
    : supabase.from("repositories").upsert(record, { onConflict: "user_id, github_repository_id" });
  const { data, error } = await query.select("id, full_name").single();

  if (error || !data) {
    throw new Error("Repository persistence failed");
  }

  return data;
}

export async function syncPullRequest(
  userId: string,
  pullRequest: SurfacePullRequest | SurfacePullRequestDetails,
  repositoryId?: string,
  files?: SyncFile[] | SurfaceChangedFile[],
  options?: { useAdmin?: boolean },
): Promise<PersistedPullRequest> {
  const supabase = options?.useAdmin ? createAdminClient() : await createClient();
  const persistedRepositoryId = repositoryId ?? (await findRepositoryId(userId, pullRequest.repositoryFullName, options));

  if (!persistedRepositoryId) {
    throw new Error("Repository must be persisted before its pull request");
  }

  const { data, error } = await supabase
    .from("pull_requests")
    .upsert(pullRequestRecord(userId, persistedRepositoryId, pullRequest), { onConflict: "user_id, repository_full_name, github_pr_number" })
    .select("id")
    .single();

  if (error || !data) {
    throw new Error(`Pull request persistence failed: ${error?.message ?? "no row returned"}`);
  }

  if (files && files.length > 0) {
    const fileRows = files.map((file) => buildPullRequestFileRecord({
      pullRequestId: data.id,
      file,
    }));
    const fileResult = await supabase
      .from("pull_request_files")
      .upsert(fileRows, { onConflict: "pull_request_id, filename" });

    if (fileResult.error) {
      throw new Error(`Changed-file persistence failed: ${fileResult.error.message}`);
    }
  }

  return data;
}

async function findRepositoryId(userId: string, fullName: string, options?: { useAdmin?: boolean }) {
  const supabase = options?.useAdmin ? createAdminClient() : await createClient();
  const { data, error } = await supabase
    .from("repositories")
    .select("id")
    .eq("user_id", userId)
    .eq("full_name", fullName)
    .maybeSingle();

  if (error) {
    throw new Error("Repository lookup failed");
  }

  return data?.id ?? null;
}

export async function syncRepositoryCatalog(
  userId: string,
  repositories: SurfaceRepository[],
  pullRequests: SurfacePullRequest[],
  options?: { useAdmin?: boolean },
) {
  const persistedRepositories: PersistedRepository[] = [];
  const repositoryResults = await Promise.allSettled(repositories.map((repository) =>
    syncRepository(userId, repository, options),
  ));

  repositoryResults.forEach((result, index) => {
    if (result.status === "fulfilled") {
      persistedRepositories.push(result.value);
      return;
    }

    console.warn("Surface repository synchronization failed", {
      userId,
      repository: repositories[index]?.fullName ?? "unknown",
      error: result.reason instanceof Error ? result.reason.message : "unknown_error",
    });
  });

  const repositoryIds = new Map(persistedRepositories.map((repository) => [repository.full_name, repository.id]));

  const pullRequestResults = await Promise.allSettled(pullRequests.map((pullRequest) => {
    const repositoryId = repositoryIds.get(pullRequest.repositoryFullName);
    if (!repositoryId) {
      throw new Error("Pull request repository was not present in the catalog");
    }

    return syncPullRequest(userId, pullRequest, repositoryId, undefined, options);
  }));

  pullRequestResults.forEach((result, index) => {
    if (result.status === "rejected") {
      console.warn("Surface pull request synchronization failed", {
        userId,
        pullRequest: `${pullRequests[index]?.repositoryFullName ?? "unknown"}#${pullRequests[index]?.number ?? "unknown"}`,
        error: result.reason instanceof Error ? result.reason.message : "unknown_error",
      });
    }
  });

  return { repositories: persistedRepositories, pullRequests };
}