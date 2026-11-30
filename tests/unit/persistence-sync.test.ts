import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncPullRequest, syncRepository, syncRepositoryCatalog } from "@/lib/persistence/sync";
import type { SurfacePullRequest, SurfaceRepository } from "@/lib/github/types";

const { mockClient } = vi.hoisted(() => ({ mockClient: { from: vi.fn() } }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn().mockResolvedValue(mockClient),
}));

function query(data: unknown, error: null | { message: string } = null) {
  const builder = {
    upsert: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error }),
    single: vi.fn().mockResolvedValue({ data, error }),
  };
  return builder;
}

const repository: SurfaceRepository = {
  id: "123",
  owner: "octocat",
  name: "surface",
  fullName: "octocat/surface",
  description: null,
  isPrivate: false,
  defaultBranch: "main",
  url: "https://github.com/octocat/surface",
  updatedAt: "2026-08-26T00:00:00Z",
  openIssuesCount: 2,
  language: "TypeScript",
};

const pullRequest: SurfacePullRequest = {
  id: "456",
  number: 7,
  title: "Improve persistence",
  repositoryOwner: "octocat",
  repositoryName: "surface",
  repositoryFullName: "octocat/surface",
  author: "octocat",
  state: "open",
  isDraft: false,
  createdAt: "2026-08-26T00:00:00Z",
  updatedAt: "2026-08-26T00:00:00Z",
  closedAt: null,
  url: "https://github.com/octocat/surface/pull/7",
  labels: [],
};

describe("persistence synchronization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("upserts a repository using the authenticated user and external id", async () => {
    const repositoryQuery = query({ id: "repo-1", full_name: repository.fullName });
    const existingQuery = query(null);
    mockClient.from.mockReturnValueOnce(existingQuery).mockReturnValueOnce(repositoryQuery);

    await expect(syncRepository("user-a", repository)).resolves.toEqual({ id: "repo-1", full_name: repository.fullName });
    expect(repositoryQuery.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "user-a", github_repository_id: 123 }), { onConflict: "user_id, github_repository_id" });
  });

  it("updates an existing repository with its canonical GitHub ID", async () => {
    const existingQuery = query({ id: "repo-1", full_name: repository.fullName });
    const repositoryQuery = query({ id: "repo-1", full_name: repository.fullName });
    mockClient.from.mockReturnValueOnce(existingQuery).mockReturnValueOnce(repositoryQuery);

    await syncRepository("user-a", repository);

    expect(repositoryQuery.update).toHaveBeenCalledWith(expect.objectContaining({
      github_repository_id: 123,
      full_name: repository.fullName,
    }));
    expect(repositoryQuery.upsert).not.toHaveBeenCalled();
  });

  it("rejects owner/repo strings instead of deriving a repository ID", async () => {
    const invalidRepository = { ...repository, id: repository.fullName };

    await expect(syncRepository("user-a", invalidRepository)).rejects.toThrow("GitHub repository ID must be a positive numeric ID");
    expect(mockClient.from).not.toHaveBeenCalled();
  });

  it("upserts PRs and files through the persisted repository", async () => {
    const pullRequestQuery = query({ id: "pr-1" });
    const fileQuery = query(null);
    mockClient.from.mockReturnValueOnce(pullRequestQuery).mockReturnValueOnce(fileQuery);

    await expect(syncPullRequest("user-a", pullRequest, "repo-1", [{
      path: "src/index.ts",
      status: "modified",
      additions: 1,
      deletions: 0,
      changes: 1,
      patch: "+new",
      previousFilename: null,
      isBinary: false,
    }])).resolves.toEqual({ id: "pr-1" });
    expect(pullRequestQuery.upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: "user-a", repository_id: "repo-1", github_pr_id: 456 }), { onConflict: "user_id, repository_full_name, github_pr_number" });
    expect(fileQuery.upsert).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ pull_request_id: "pr-1", filename: "src/index.ts" })]), { onConflict: "pull_request_id, filename" });
  });

  it("does not clear analysis identity fields during lightweight catalog sync", async () => {
    const pullRequestQuery = query({ id: "pr-1" });
    mockClient.from.mockReturnValueOnce(pullRequestQuery);

    await syncPullRequest("user-a", pullRequest, "repo-1");

    const [record] = pullRequestQuery.upsert.mock.calls[0] as [Record<string, unknown>];
    expect(record).not.toHaveProperty("head_sha");
    expect(record).not.toHaveProperty("base_sha");
  });

  it("syncs repositories before associating catalog PRs", async () => {
    const repositoryQuery = query({ id: "repo-1", full_name: repository.fullName });
    const existingQuery = query(null);
    const pullRequestQuery = query({ id: "pr-1" });
    mockClient.from.mockReturnValueOnce(existingQuery).mockReturnValueOnce(repositoryQuery).mockReturnValueOnce(pullRequestQuery);

    await syncRepositoryCatalog("user-a", [repository], [pullRequest]);

    expect(pullRequestQuery.upsert).toHaveBeenCalledWith(expect.objectContaining({ repository_id: "repo-1" }), { onConflict: "user_id, repository_full_name, github_pr_number" });
  });
});