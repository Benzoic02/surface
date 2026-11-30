import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadReportPageData } from "@/lib/reports/data";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import type { SurfacePullRequestDetails } from "@/lib/github/types";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext, type SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { getLatestAnalysisForPullRequest, getPullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";

vi.mock("@/lib/github/service", () => ({
  getAuthenticatedGitHubIntegration: vi.fn(),
  GitHubApiError: class GitHubApiError extends Error {
    constructor(public readonly status: number, public readonly isRateLimited: boolean) {
      super(`GitHub request failed with ${status}`);
    }
  },
}));
vi.mock("@/lib/pull-requests/service", () => ({
  getPullRequest: vi.fn(),
  getPullRequestFiles: vi.fn(),
}));
vi.mock("@/lib/pull-requests/context", () => ({
  buildPullRequestAnalysisContext: vi.fn(),
}));
vi.mock("@/lib/analysis/repository", () => ({
  getLatestAnalysisForPullRequest: vi.fn(),
  getPullRequestAnalysisLifecycle: vi.fn(),
}));
vi.mock("@/lib/persistence/sync", () => ({
  syncRepository: vi.fn().mockResolvedValue({ id: "repo-1", full_name: "Benzoic02/surface" }),
  syncPullRequest: vi.fn().mockResolvedValue({ id: "pr-5" }),
}));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedPullRequest = vi.mocked(getPullRequest);
const mockedFiles = vi.mocked(getPullRequestFiles);
const mockedContext = vi.mocked(buildPullRequestAnalysisContext);
const mockedPersisted = vi.mocked(getLatestAnalysisForPullRequest);
const mockedLifecycle = vi.mocked(getPullRequestAnalysisLifecycle);

const integration = { userId: "user-42", providerToken: "server-token" };
const pullRequest: SurfacePullRequestDetails = {
  id: "pr-5",
  number: 5,
  githubRepositoryId: 123,
  title: "feat: add GitHub authentication foundation",
  body: "body",
  repositoryOwner: "Benzoic02",
  repositoryName: "surface",
  repositoryFullName: "Benzoic02/surface",
  author: "Benzoic02",
  state: "closed",
  isDraft: false,
  createdAt: "2026-08-09T00:00:00Z",
  updatedAt: "2026-08-10T00:00:00Z",
  closedAt: null,
  url: "https://github.com/Benzoic02/surface/pull/5",
  labels: [],
  merged: true,
  baseBranch: "main",
  headBranch: "feature/auth",
  baseSha: "base-sha",
  headSha: "head-sha",
  additions: 12,
  deletions: 4,
  changedFiles: 2,
};

const files = {
  files: [{ path: "src/auth.ts", status: "modified", additions: 5, deletions: 1, changes: 6, patch: "patch", previousFilename: null, isBinary: false }],
  pagination: { pagesFetched: 1, filesFetched: 1, truncated: false },
};

const context: SurfacePullRequestAnalysisInput = {
  repository: { owner: "Benzoic02", name: "surface", fullName: "Benzoic02/surface" },
  pullRequest,
  changedFiles: files.files.map((file) => ({ ...file, patchTruncated: false, patchOmitted: false })),
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
};

describe("report page data loader", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedIntegration.mockResolvedValue({ ok: true, integration });
    mockedPullRequest.mockResolvedValue(pullRequest);
    mockedFiles.mockResolvedValue(files);
    mockedContext.mockReturnValue(context);
    mockedPersisted.mockResolvedValue(null);
    mockedLifecycle.mockResolvedValue({ latestStatus: "not_analyzed", latestJob: null, history: [] });
  });

  it("rejects invalid route params", async () => {
    await expect(loadReportPageData({ owner: "bad/value", repository: "surface", pullNumber: "0" })).resolves.toMatchObject({ ok: false, status: 400 });
  });

  it("rejects unauthenticated users", async () => {
    mockedIntegration.mockResolvedValue({ ok: false, reason: "unauthenticated" });

    await expect(loadReportPageData({ owner: "Benzoic02", repository: "surface", pullNumber: "5" })).resolves.toMatchObject({ ok: false, status: 401 });
  });

  it("loads the real PR, changed files, and persisted analysis", async () => {
    const persisted: SurfaceAnalysisResult = {
      pullRequest: { id: "pr-5", number: 5, repositoryFullName: "Benzoic02/surface" },
      repository: { owner: "Benzoic02", name: "surface", fullName: "Benzoic02/surface" },
      provider: "google-gemini",
      model: "gemini-2.5-flash",
      analyzedAt: "2026-08-11T00:00:00Z",
      status: "completed",
      context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
      summary: "The PR is okay.",
      findings: [],
    };
    mockedPersisted.mockResolvedValue(persisted);

    await expect(loadReportPageData({ owner: "Benzoic02", repository: "surface", pullNumber: "5" })).resolves.toMatchObject({
      ok: true,
      data: {
        pullRequest: expect.objectContaining({ number: 5, repositoryFullName: "Benzoic02/surface" }),
      },
    });
    expect(mockedIntegration).toHaveBeenCalledWith({
      requireInstallation: true,
      repositoryFullName: "Benzoic02/surface",
    });
    const { syncRepository } = await import("@/lib/persistence/sync");
    expect(syncRepository).toHaveBeenCalledWith("user-42", expect.objectContaining({
      id: "123",
      fullName: "Benzoic02/surface",
    }));
  });

  it("keeps the report available when report persistence fails", async () => {
    const { syncRepository } = await import("@/lib/persistence/sync");
    vi.mocked(syncRepository).mockRejectedValueOnce(new Error("RLS rejected write"));

    await expect(loadReportPageData({ owner: "Benzoic02", repository: "surface", pullNumber: "5" })).resolves.toMatchObject({
      ok: true,
      data: { pullRequest: expect.objectContaining({ number: 5 }), changedFiles: files.files },
    });
  });

  it("maps GitHub request failures to user-safe error states", async () => {
    mockedPullRequest.mockRejectedValue(new GitHubApiError(404, false));

    await expect(loadReportPageData({ owner: "Benzoic02", repository: "surface", pullNumber: "5" })).resolves.toMatchObject({ ok: false, status: 404 });
  });
});
