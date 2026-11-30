import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveAnalysisResult } from "@/lib/analysis/repository";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";
import type { SurfacePullRequestDetails } from "@/lib/github/types";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";

const { mockedCreateClient, mockedSyncPullRequest, mockedSyncRepository } = vi.hoisted(() => ({
  mockedCreateClient: vi.fn(),
  mockedSyncPullRequest: vi.fn(),
  mockedSyncRepository: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockedCreateClient,
  createAdminClient: vi.fn(),
}));
vi.mock("@/lib/persistence/sync", () => ({
  syncPullRequest: mockedSyncPullRequest,
  syncRepository: mockedSyncRepository,
}));

const pullRequest: SurfacePullRequestDetails = {
  id: "github-pr-5",
  number: 5,
  githubRepositoryId: 123,
  title: "Keep canonical repository identity",
  body: null,
  repositoryOwner: "octocat",
  repositoryName: "surface",
  repositoryFullName: "octocat/surface",
  author: "octocat",
  state: "open",
  isDraft: false,
  createdAt: "2026-08-26T00:00:00Z",
  updatedAt: "2026-08-26T00:00:00Z",
  closedAt: null,
  url: "https://github.com/octocat/surface/pull/5",
  labels: [],
  merged: false,
  baseBranch: "main",
  headBranch: "feature/identity",
  baseSha: "base-sha",
  headSha: "head-sha",
  additions: 1,
  deletions: 0,
  changedFiles: 1,
};

const result: SurfaceAnalysisResult = {
  pullRequest: { id: pullRequest.id, number: pullRequest.number, repositoryFullName: pullRequest.repositoryFullName },
  repository: { owner: "octocat", name: "surface", fullName: "octocat/surface" },
  provider: "deterministic",
  model: "none",
  analyzedAt: "2026-08-26T00:00:00Z",
  status: "completed",
  context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
  summary: "Analysis complete.",
  findings: [],
};

describe("analysis result persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedSyncRepository.mockResolvedValue({ id: "repo-db-1", full_name: "octocat/surface" });
    mockedSyncPullRequest.mockResolvedValue({ id: "pr-db-1" });

    const makeInsertQuery = (id: string) => {
      const query = {
        insert: vi.fn(() => query),
        select: vi.fn(() => query),
        single: vi.fn().mockResolvedValue({ data: { id }, error: null }),
      };
      return query;
    };
    const analysisRunQuery = makeInsertQuery("analysis-run-1");
    const analysisResultQuery = makeInsertQuery("analysis-result-1");
    mockedCreateClient.mockResolvedValue({
      from: vi.fn((table: string) => table === "analysis_runs" ? analysisRunQuery : analysisResultQuery),
    });
  });

  it("persists against the canonical GitHub ID and returns the database repository key", async () => {
    const persisted = await saveAnalysisResult({
      userId: "user-1",
      pullRequest,
      result,
    });

    expect(mockedSyncRepository).toHaveBeenCalledWith("user-1", expect.objectContaining({
      id: "123",
      fullName: "octocat/surface",
    }), { useAdmin: undefined });
    expect(persisted).toEqual({
      ok: true,
      repositoryId: "repo-db-1",
      pullRequestId: "pr-db-1",
      analysisId: "analysis-run-1",
    });
  });
});
