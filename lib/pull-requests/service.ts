import "server-only";

import { githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import type {
  GitHubPullRequestFileResponse,
  GitHubPullRequestResponse,
  GitHubPullRequestSearchItem,
  GitHubPullRequestSearchResponse,
  SurfaceChangedFile,
  SurfacePullRequest,
  SurfacePullRequestDetails,
} from "@/lib/github/types";
import { mapWithConcurrency } from "@/lib/github/map-with-concurrency";

export const PULL_REQUEST_FILES_PER_PAGE = 100;
export const MAX_PULL_REQUEST_FILE_PAGES = 10;
export const MAX_PULL_REQUEST_FILES = PULL_REQUEST_FILES_PER_PAGE * MAX_PULL_REQUEST_FILE_PAGES;
const PULL_REQUEST_DETAIL_CONCURRENCY = 8;

function repositoryFromUrl(repositoryUrl: string) {
  const marker = "/repos/";
  const index = repositoryUrl.indexOf(marker);

  if (index === -1) {
    return { owner: "", name: "", fullName: "" };
  }

  const fullName = repositoryUrl.slice(index + marker.length);
  const [owner = "", name = ""] = fullName.split("/");
  return { owner, name, fullName };
}

function normalizePullRequest(item: GitHubPullRequestSearchItem): SurfacePullRequest {
  const repository = repositoryFromUrl(item.repository_url);

  return {
    id: String(item.id),
    number: item.number,
    title: item.title,
    repositoryOwner: repository.owner,
    repositoryName: repository.name,
    repositoryFullName: repository.fullName,
    author: item.user?.login ?? null,
    state: item.state,
    isDraft: item.draft ?? false,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    closedAt: item.closed_at,
    url: item.html_url,
    labels: item.labels.map((label) => label.name),
  };
}

export async function getPullRequests(
  integration: AuthenticatedGitHubIntegration,
  githubLogin: string,
): Promise<SurfacePullRequest[]> {
  const query = encodeURIComponent(`is:pr involves:${githubLogin} archived:false`);
  const response = await githubJson<GitHubPullRequestSearchResponse>(
    integration,
    `https://api.github.com/search/issues?q=${query}&per_page=50`,
  );

  if (!response || !Array.isArray(response.items)) {
    throw new Error("GitHub returned an invalid pull request search response");
  }

  const pullRequests = response.items
    .filter((item) => Boolean(item.pull_request))
    .map((item) => ({ item, pullRequest: normalizePullRequest(item) }));

  return mapWithConcurrency(pullRequests, PULL_REQUEST_DETAIL_CONCURRENCY, async ({ item, pullRequest }) => {
    const detailsUrl = item.pull_request?.url;
    if (!detailsUrl) return pullRequest;

    try {
      const details = await githubJson<GitHubPullRequestResponse>(integration, detailsUrl);
      return details.head?.sha ? { ...pullRequest, headSha: details.head.sha } : pullRequest;
    } catch {
      return pullRequest;
    }
  });
}

function normalizePullRequestDetails(
  item: GitHubPullRequestResponse,
  owner: string,
  repository: string,
): SurfacePullRequestDetails {
  const githubRepositoryId = item.base?.repo?.id;
  if (typeof githubRepositoryId !== "number" || !Number.isSafeInteger(githubRepositoryId) || githubRepositoryId <= 0) {
    throw new Error("GitHub returned an invalid pull request repository ID");
  }

  return {
    id: String(item.id),
    number: item.number,
    title: item.title,
    githubRepositoryId,
    body: item.body,
    repositoryOwner: owner,
    repositoryName: repository,
    repositoryFullName: item.repository?.full_name ?? `${owner}/${repository}`,
    author: item.user?.login ?? null,
    state: item.state,
    isDraft: item.draft ?? false,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
    closedAt: item.closed_at,
    url: item.html_url,
    labels: item.labels.map((label) => label.name),
    merged: item.merged ?? null,
    baseBranch: item.base?.ref ?? null,
    headBranch: item.head?.ref ?? null,
    baseSha: item.base?.sha ?? null,
    headSha: item.head?.sha ?? null,
    additions: item.additions,
    deletions: item.deletions,
    changedFiles: item.changed_files,
  };
}

function normalizeChangedFile(item: GitHubPullRequestFileResponse): SurfaceChangedFile {
  return {
    path: item.filename,
    status: item.status,
    additions: item.additions,
    deletions: item.deletions,
    changes: item.changes,
    patch: item.patch ?? null,
    previousFilename: item.previous_filename ?? null,
    isBinary: item.patch === undefined,
  };
}

export async function getPullRequest(
  integration: AuthenticatedGitHubIntegration,
  owner: string,
  repository: string,
  number: number,
): Promise<SurfacePullRequestDetails> {
  const response = await githubJson<GitHubPullRequestResponse>(
    integration,
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${number}`,
  );

  if (!response || typeof response.number !== "number" || typeof response.title !== "string") {
    throw new Error("GitHub returned an invalid pull request response");
  }

  return normalizePullRequestDetails(response, owner, repository);
}

export type PullRequestFilesResult = {
  files: SurfaceChangedFile[];
  pagination: {
    pagesFetched: number;
    filesFetched: number;
    truncated: boolean;
  };
};

export async function getPullRequestFiles(
  integration: AuthenticatedGitHubIntegration,
  owner: string,
  repository: string,
  number: number,
): Promise<PullRequestFilesResult> {
  const files: SurfaceChangedFile[] = [];
  let pagesFetched = 0;
  let truncated = false;

  while (pagesFetched < MAX_PULL_REQUEST_FILE_PAGES && files.length < MAX_PULL_REQUEST_FILES) {
    const page = pagesFetched + 1;
    const response = await githubJson<GitHubPullRequestFileResponse[]>(
      integration,
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/pulls/${number}/files?per_page=${PULL_REQUEST_FILES_PER_PAGE}&page=${page}`,
    );

    if (!Array.isArray(response)) {
      throw new Error("GitHub returned an invalid pull request files response");
    }

    pagesFetched += 1;
    files.push(...response.map(normalizeChangedFile));

    if (response.length < PULL_REQUEST_FILES_PER_PAGE) {
      break;
    }

    if (pagesFetched === MAX_PULL_REQUEST_FILE_PAGES || files.length >= MAX_PULL_REQUEST_FILES) {
      truncated = true;
    }
  }

  return {
    files: files.slice(0, MAX_PULL_REQUEST_FILES),
    pagination: { pagesFetched, filesFetched: Math.min(files.length, MAX_PULL_REQUEST_FILES), truncated },
  };
}