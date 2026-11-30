import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getPullRequest,
  getPullRequestFiles,
  MAX_PULL_REQUEST_FILE_PAGES,
  PULL_REQUEST_FILES_PER_PAGE,
} from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext, getPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import type { SurfacePullRequestDetails } from "@/lib/github/types";

vi.mock("@/lib/github/service", async () => {
  const actual = await vi.importActual<typeof import("@/lib/github/service")>("@/lib/github/service");
  return { ...actual, githubJson: vi.fn() };
});

const mockedGithubJson = vi.mocked(githubJson);
const integration: AuthenticatedGitHubIntegration = { userId: "user-1", providerToken: "test-token" };

function pullRequestFixture(): SurfacePullRequestDetails {
  return {
    id: "501",
    number: 7,
    githubRepositoryId: 123,
    title: "Add review context",
    body: "PR description",
    repositoryOwner: "benzoic",
    repositoryName: "surface",
    repositoryFullName: "benzoic/surface",
    author: "octocat",
    state: "open",
    isDraft: false,
    createdAt: "2026-08-20T10:00:00Z",
    updatedAt: "2026-08-23T10:00:00Z",
    closedAt: null,
    url: "https://github.com/benzoic/surface/pull/7",
    labels: ["analysis"],
    merged: false,
    baseBranch: "main",
    headBranch: "feature/context",
    baseSha: "base-sha",
    headSha: "head-sha",
    additions: 12,
    deletions: 3,
    changedFiles: 2,
  };
}

function fileFixture(overrides: Record<string, unknown> = {}) {
  return {
    filename: "src/context.ts",
    status: "modified",
    additions: 3,
    deletions: 1,
    changes: 4,
    patch: "@@ -1 +1 @@\n-old\n+new",
    ...overrides,
  };
}

function normalizedFileFixture(overrides: Partial<{
  path: string;
  patch: string | null;
  isBinary: boolean;
  additions: number;
  deletions: number;
  changes: number;
}> = {}) {
  return {
    path: "src/context.ts",
    status: "modified",
    additions: 3,
    deletions: 1,
    changes: 4,
    patch: "@@ -1 +1 @@\n-old\n+new",
    previousFilename: null,
    isBinary: false,
    ...overrides,
  };
}

describe("individual GitHub pull request retrieval", () => {
  beforeEach(() => vi.clearAllMocks());

  it("normalizes individual PR metadata without exposing the provider token", async () => {
    mockedGithubJson.mockResolvedValue({
      id: 501,
      number: 7,
      title: "Add review context",
      body: "PR description",
      state: "open",
      draft: false,
      merged: false,
      html_url: "https://github.com/benzoic/surface/pull/7",
      user: { login: "octocat" },
      created_at: "2026-08-20T10:00:00Z",
      updated_at: "2026-08-23T10:00:00Z",
      closed_at: null,
      merged_at: null,
      labels: [{ name: "analysis" }],
      base: { ref: "main", sha: "base-sha", repo: { id: 123 } },
      head: { ref: "feature/context", sha: "head-sha" },
      additions: 12,
      deletions: 3,
      changed_files: 2,
      repository: { full_name: "benzoic/surface" },
    });

    const result = await getPullRequest(integration, "benzoic", "surface", 7);

    expect(result).toEqual(pullRequestFixture());
    expect(JSON.stringify(result)).not.toContain("test-token");
    expect(mockedGithubJson).toHaveBeenCalledWith(
      integration,
      "https://api.github.com/repos/benzoic/surface/pulls/7",
    );
  });

  it("rejects PR details without a canonical numeric GitHub repository ID", async () => {
    mockedGithubJson.mockResolvedValue({
      id: 501,
      number: 7,
      title: "Add review context",
      state: "open",
      html_url: "https://github.com/benzoic/surface/pull/7",
      created_at: "2026-08-20T10:00:00Z",
      updated_at: "2026-08-23T10:00:00Z",
      closed_at: null,
      labels: [],
      base: { ref: "main", sha: "base-sha" },
    });

    await expect(getPullRequest(integration, "benzoic", "surface", 7))
      .rejects.toThrow("GitHub returned an invalid pull request repository ID");
  });

  it("propagates a missing PR/API failure safely", async () => {
    mockedGithubJson.mockRejectedValue(new Error("GitHub request failed with 404"));

    await expect(getPullRequest(integration, "benzoic", "surface", 404)).rejects.toThrow("404");
  });
});

describe("GitHub pull request files", () => {
  beforeEach(() => vi.clearAllMocks());

  it("normalizes renamed, deleted, and missing-patch files", async () => {
    mockedGithubJson.mockResolvedValue([
      fileFixture({ filename: "src/new-name.ts", previous_filename: "src/old-name.ts", status: "renamed" }),
      fileFixture({ filename: "src/removed.ts", status: "removed", patch: undefined }),
      fileFixture({ filename: "assets/logo.bin", status: "added", patch: undefined }),
    ]);

    await expect(getPullRequestFiles(integration, "benzoic", "surface", 7)).resolves.toEqual({
      files: [
        {
          path: "src/new-name.ts",
          status: "renamed",
          additions: 3,
          deletions: 1,
          changes: 4,
          patch: "@@ -1 +1 @@\n-old\n+new",
          previousFilename: "src/old-name.ts",
          isBinary: false,
        },
        {
          path: "src/removed.ts",
          status: "removed",
          additions: 3,
          deletions: 1,
          changes: 4,
          patch: null,
          previousFilename: null,
          isBinary: true,
        },
        {
          path: "assets/logo.bin",
          status: "added",
          additions: 3,
          deletions: 1,
          changes: 4,
          patch: null,
          previousFilename: null,
          isBinary: true,
        },
      ],
      pagination: { pagesFetched: 1, filesFetched: 3, truncated: false },
    });
  });

  it("fetches multiple pages and stops at the first short page", async () => {
    mockedGithubJson
      .mockResolvedValueOnce(Array.from({ length: PULL_REQUEST_FILES_PER_PAGE }, (_, index) => fileFixture({ filename: `src/${index}.ts` })))
      .mockResolvedValueOnce([fileFixture({ filename: "src/last.ts" })]);

    const result = await getPullRequestFiles(integration, "benzoic", "surface", 7);

    expect(result.files).toHaveLength(PULL_REQUEST_FILES_PER_PAGE + 1);
    expect(result.pagination).toEqual({ pagesFetched: 2, filesFetched: 101, truncated: false });
    expect(mockedGithubJson).toHaveBeenCalledTimes(2);
  });

  it("reports incomplete context when the page safety limit is reached", async () => {
    mockedGithubJson.mockImplementation(async () =>
      Array.from({ length: PULL_REQUEST_FILES_PER_PAGE }, (_, index) => fileFixture({ filename: `src/${index}.ts` })),
    );

    const result = await getPullRequestFiles(integration, "benzoic", "surface", 7);

    expect(mockedGithubJson).toHaveBeenCalledTimes(MAX_PULL_REQUEST_FILE_PAGES);
    expect(result.files).toHaveLength(PULL_REQUEST_FILES_PER_PAGE * MAX_PULL_REQUEST_FILE_PAGES);
    expect(result.pagination.truncated).toBe(true);
  });

  it("rejects malformed file responses", async () => {
    mockedGithubJson.mockResolvedValue({ files: [] });

    await expect(getPullRequestFiles(integration, "benzoic", "surface", 7)).rejects.toThrow("invalid pull request files response");
  });
});

describe("bounded Surface pull request context", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps a normal PR context complete", () => {
    const result = buildPullRequestAnalysisContext(pullRequestFixture(), {
      files: [normalizedFileFixture()],
      pagination: { pagesFetched: 1, filesFetched: 1, truncated: false },
    });

    expect(result.completeness).toEqual({ complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 });
    expect(result.changedFiles[0]?.patchOmitted).toBe(false);
    expect(JSON.stringify(result)).not.toContain("test-token");
  });

  it("does not block analysis when GitHub omits patches for binary files", () => {
    const result = buildPullRequestAnalysisContext(pullRequestFixture(), {
      files: [
        normalizedFileFixture({ path: "app/favicon.ico", patch: null, isBinary: true, additions: 0, deletions: 0, changes: 0 }),
        normalizedFileFixture({ path: "app/page.tsx" }),
      ],
      pagination: { pagesFetched: 1, filesFetched: 2, truncated: false },
    });

    expect(result.completeness).toEqual({ complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 });
    expect(result.changedFiles[0]).toMatchObject({ path: "app/favicon.ico", patch: null, patchOmitted: true });
  });

  it("truncates oversized patches while preserving file metadata", () => {
    const result = buildPullRequestAnalysisContext(
      pullRequestFixture(),
      { files: [normalizedFileFixture({ patch: "1234567890" })], pagination: { pagesFetched: 1, filesFetched: 1, truncated: false } },
      { maxTotalPatchCharacters: 6, maxFilePatchCharacters: 4 },
    );

    expect(result.changedFiles[0]).toMatchObject({
      path: "src/context.ts",
      additions: 3,
      deletions: 1,
      patch: "1234",
      patchTruncated: true,
      patchOmitted: false,
    });
    expect(result.completeness).toEqual({ complete: false, filesTruncated: false, patchesTruncated: true, filesOmitted: 0 });
  });

  it("omits later patch content after the total limit and reports incompleteness", () => {
    const result = buildPullRequestAnalysisContext(
      pullRequestFixture(),
      { files: [normalizedFileFixture({ path: "first.ts", patch: "123456" }), normalizedFileFixture({ path: "second.ts", patch: "abcdef" })], pagination: { pagesFetched: 1, filesFetched: 2, truncated: false } },
      { maxTotalPatchCharacters: 6, maxFilePatchCharacters: 20 },
    );

    expect(result.changedFiles[0]?.patch).toBe("123456");
    expect(result.changedFiles[1]).toMatchObject({ path: "second.ts", patch: null, patchOmitted: true });
    expect(result.completeness).toEqual({ complete: false, filesTruncated: false, patchesTruncated: false, filesOmitted: 1 });
  });

  it("carries file-pagination truncation into context completeness", () => {
    const result = buildPullRequestAnalysisContext(pullRequestFixture(), {
      files: [],
      pagination: { pagesFetched: MAX_PULL_REQUEST_FILE_PAGES, filesFetched: 1000, truncated: true },
    });

    expect(result.completeness).toEqual({ complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 0 });
  });

  it("keeps all fourteen changed files for a closed PR in the canonical context", async () => {
    mockedGithubJson
      .mockResolvedValueOnce({
        id: 501,
        number: 17,
        title: "Closed production pull request",
        body: null,
        state: "closed",
        draft: false,
        merged: false,
        html_url: "https://github.com/Benzoic02/Surface/pull/17",
        user: { login: "octocat" },
        created_at: "2026-08-20T10:00:00Z",
        updated_at: "2026-08-23T10:00:00Z",
        closed_at: "2026-08-23T10:00:00Z",
        merged_at: null,
        labels: [],
        base: { ref: "main", sha: "base-sha", repo: { id: 123 } },
        head: { ref: "feature/17", sha: "head-sha" },
        additions: 309,
        deletions: 47,
        changed_files: 14,
        repository: { full_name: "Benzoic02/Surface" },
      })
      .mockResolvedValueOnce(Array.from({ length: 14 }, (_, index) => fileFixture({ filename: `actual/file-${index + 1}.ts` })));

    const result = await getPullRequestAnalysisContext(integration, "Benzoic02", "Surface", 17);
    expect(result.pullRequest.state).toBe("closed");
    expect(result.changedFiles).toHaveLength(14);
    expect(result.changedFiles.map((file) => file.path)).toEqual(Array.from({ length: 14 }, (_, index) => `actual/file-${index + 1}.ts`));
    expect(result.changedFiles.every((file) => file.patch && !file.patchOmitted)).toBe(true);
    expect(result.completeness.complete).toBe(true);
  });
});