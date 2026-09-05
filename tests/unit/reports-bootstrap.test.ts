import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  resolveSurfaceRepository,
  selectRecentSurfacePullRequests,
  bootstrapRecentSurfacePullRequests,
} from "@/lib/reports/bootstrap";
import { getCurrentGitHubUser, githubJson } from "@/lib/github/service";
import { getRepositories } from "@/lib/repositories/service";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";
import { syncRepository, syncPullRequest } from "@/lib/persistence/sync";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { getAnalysisJobByIdempotencyKey } from "@/lib/analysis/analysis-jobs-repository";

vi.mock("@/lib/github/service", () => ({
  githubJson: vi.fn(),
  getCurrentGitHubUser: vi.fn(),
}));

vi.mock("@/lib/repositories/service", () => ({
  getRepositories: vi.fn(),
}));

vi.mock("@/lib/persistence/sync", () => ({
  syncRepository: vi.fn(),
  syncPullRequest: vi.fn(),
}));

vi.mock("@/lib/pull-requests/service", () => ({
  getPullRequest: vi.fn(),
  getPullRequestFiles: vi.fn(),
}));

vi.mock("@/lib/analysis/pipeline", () => ({
  analyzePullRequestIntelligence: vi.fn(),
}));

vi.mock("@/lib/analysis/analysis-jobs-repository", () => ({
  getAnalysisJobByIdempotencyKey: vi.fn(),
}));
vi.mock("@/lib/billing/entitlements", () => ({ claimMonitoredPullRequest: vi.fn().mockResolvedValue({ ok: true, reason: null }) }));

const mockedGithubJson = vi.mocked(githubJson);
const mockedCurrentGitHubUser = vi.mocked(getCurrentGitHubUser);
const mockedRepositories = vi.mocked(getRepositories);
const mockedSyncRepository = vi.mocked(syncRepository);
const mockedSyncPullRequest = vi.mocked(syncPullRequest);
const mockedPullRequest = vi.mocked(getPullRequest);
const mockedPullRequestFiles = vi.mocked(getPullRequestFiles);
const mockedAnalyze = vi.mocked(analyzePullRequestIntelligence);
const mockedGetAnalysisJobByIdempotencyKey = vi.mocked(getAnalysisJobByIdempotencyKey);

describe("report bootstrap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedCurrentGitHubUser.mockResolvedValue({ login: "octocat" } as any);
  });

  it("resolves only the connected surface repository", async () => {
    mockedRepositories.mockResolvedValue([
      { id: "1", owner: "octocat", name: "dashboard", fullName: "octocat/dashboard", description: null, isPrivate: false, defaultBranch: "main", url: "https://github.com/octocat/dashboard", updatedAt: "2026-09-01T00:00:00Z", openIssuesCount: 0, language: null },
      { id: "2", owner: "octocat", name: "surface", fullName: "octocat/surface", description: "Surface", isPrivate: false, defaultBranch: "main", url: "https://github.com/octocat/surface", updatedAt: "2026-09-02T00:00:00Z", openIssuesCount: 0, language: null },
      { id: "3", owner: "other-user", name: "surface", fullName: "other-user/surface", description: "Another surface", isPrivate: false, defaultBranch: "main", url: "https://github.com/other-user/surface", updatedAt: "2026-09-03T00:00:00Z", openIssuesCount: 0, language: null },
    ] as any);

    const repo = await resolveSurfaceRepository({ userId: "user-1", providerToken: "token" } as any);

    expect(repo).toMatchObject({ fullName: "octocat/surface" });
  });

  it("selects exactly the 3 most recently updated PRs from the surface repo", async () => {
    const integration = { userId: "user-1", providerToken: "token" } as any;
    const repo = { id: "2", owner: "octocat", name: "surface", fullName: "octocat/surface", description: null, isPrivate: false, defaultBranch: "main", url: "https://github.com/octocat/surface", updatedAt: "2026-09-03T00:00:00Z", openIssuesCount: 0, language: null } as any;

    mockedGithubJson.mockResolvedValue([
      { number: 10, title: "oldest", updated_at: "2026-08-11T00:00:00Z" },
      { number: 11, title: "newest", updated_at: "2026-09-03T00:00:00Z" },
      { number: 12, title: "middle", updated_at: "2026-09-02T00:00:00Z" },
      { number: 13, title: "very new", updated_at: "2026-09-04T00:00:00Z" },
    ] as any);

    const result = await selectRecentSurfacePullRequests(integration, repo);

    expect(result.map((pr) => pr.number)).toEqual([13, 11, 12]);
    expect(result).toHaveLength(3);
  });

  it("does not create duplicate analyses for the same repo, PR, head SHA, and analysis version", async () => {
    const integration = { userId: "user-1", providerToken: "token" } as any;
    const repo = { id: "2", owner: "octocat", name: "surface", fullName: "octocat/surface", description: null, isPrivate: false, defaultBranch: "main", url: "https://github.com/octocat/surface", updatedAt: "2026-09-03T00:00:00Z", openIssuesCount: 0, language: null } as any;

    mockedGithubJson.mockImplementation(async (_integration, url: string) => {
      if (url.includes("/pulls?state=all")) {
        return [{ number: 42, title: "auth fix", updated_at: "2026-09-03T00:00:00Z" }];
      }
      return {
        id: 42,
        number: 42,
        title: "auth fix",
        body: "body",
        state: "open",
        html_url: "https://github.com/octocat/surface/pull/42",
        user: { login: "octocat" },
        created_at: "2026-09-01T00:00:00Z",
        updated_at: "2026-09-03T00:00:00Z",
        closed_at: null,
        merged_at: null,
        labels: [],
        base: { ref: "main", sha: "base-sha" },
        head: { ref: "feature/auth", sha: "sha-1" },
        additions: 10,
        deletions: 1,
        changed_files: 1,
        repository: { full_name: repo.fullName },
      };
    });
    mockedSyncRepository.mockResolvedValue({ id: "repo-1", full_name: repo.fullName } as any);
    mockedSyncPullRequest.mockResolvedValue({ id: "pr-1" } as any);
    mockedPullRequest.mockResolvedValue({
      id: "42",
      number: 42,
      title: "auth fix",
      body: "body",
      repositoryOwner: repo.owner,
      repositoryName: repo.name,
      repositoryFullName: repo.fullName,
      author: "octocat",
      state: "open",
      isDraft: false,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-03T00:00:00Z",
      closedAt: null,
      url: "https://github.com/octocat/surface/pull/42",
      labels: [],
      merged: false,
      baseBranch: "main",
      headBranch: "feature/auth",
      baseSha: "base-sha",
      headSha: "sha-1",
      additions: 10,
      deletions: 1,
      changedFiles: 1,
    } as any);
    mockedPullRequestFiles.mockResolvedValue({ files: [{ path: "src/auth.ts", status: "modified", additions: 1, deletions: 0, changes: 1, patch: "patch", previousFilename: null, isBinary: false }], pagination: { pagesFetched: 1, filesFetched: 1, truncated: false } } as any);
    mockedGetAnalysisJobByIdempotencyKey
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "job-1",
        user_id: "user-1",
        repository_id: "repo-1",
        pull_request_id: "pr-1",
        trigger_type: "manual",
        status: "completed",
        requested_at: "2026-09-03T00:00:00Z",
        head_sha: "sha-1",
        analysis_version: "v1",
        analysis_run_id: "run-1",
      } as any);
    mockedAnalyze.mockResolvedValue({ ok: true, analysis: { pullRequest: { id: "pr-1", number: 42, repositoryFullName: repo.fullName }, repository: { owner: repo.owner, name: repo.name, fullName: repo.fullName }, provider: "surface-deterministic", model: "surface-attention-v1", analyzedAt: "2026-09-03T00:00:00Z", status: "completed", context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 }, summary: "ok", findings: [] }, persisted: { ok: true, pullRequestId: "pr-1", analysisId: "analysis-id" } } as any);

    await bootstrapRecentSurfacePullRequests(integration, repo);
    await bootstrapRecentSurfacePullRequests(integration, repo);

    expect(mockedAnalyze).toHaveBeenCalledTimes(1);
  });
});
