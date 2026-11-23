import { beforeEach, describe, expect, it, vi } from "vitest";
import { GitHubApiError, githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getRepositories } from "@/lib/repositories/service";
import { getPullRequests } from "@/lib/pull-requests/service";

vi.mock("@/lib/github/service", async () => {
  const actual = await vi.importActual<typeof import("@/lib/github/service")>("@/lib/github/service");
  return { ...actual, githubJson: vi.fn() };
});

const mockedGithubJson = vi.mocked(githubJson);
const integration: AuthenticatedGitHubIntegration = { userId: "user-1", providerToken: "test-token" };

describe("GitHub data services", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("normalizes multiple repositories into SurfaceRepository values", async () => {
    mockedGithubJson.mockResolvedValue([
      {
        id: 101,
        name: "surface",
        full_name: "benzoic/surface",
        description: "Attention intelligence",
        private: true,
        default_branch: "main",
        html_url: "https://github.com/benzoic/surface",
        updated_at: "2026-08-23T10:00:00Z",
        open_issues_count: 4,
        language: "TypeScript",
        owner: { login: "benzoic" },
      },
      {
        id: 102,
        name: "docs",
        full_name: "benzoic/docs",
        description: null,
        private: false,
        default_branch: "trunk",
        html_url: "https://github.com/benzoic/docs",
        updated_at: "2026-08-22T10:00:00Z",
        open_issues_count: 0,
        language: null,
        owner: null,
      },
    ]);

    await expect(getRepositories(integration)).resolves.toEqual([
      {
        id: "101",
        owner: "benzoic",
        name: "surface",
        fullName: "benzoic/surface",
        description: "Attention intelligence",
        isPrivate: true,
        defaultBranch: "main",
        url: "https://github.com/benzoic/surface",
        updatedAt: "2026-08-23T10:00:00Z",
        openIssuesCount: 4,
        language: "TypeScript",
      },
      {
        id: "102",
        owner: "benzoic",
        name: "docs",
        fullName: "benzoic/docs",
        description: null,
        isPrivate: false,
        defaultBranch: "trunk",
        url: "https://github.com/benzoic/docs",
        updatedAt: "2026-08-22T10:00:00Z",
        openIssuesCount: 0,
        language: null,
      },
    ]);
  });

  it("rejects malformed repository responses", async () => {
    mockedGithubJson.mockResolvedValue({ repositories: "invalid" });

    await expect(getRepositories(integration)).rejects.toThrow("invalid repository response");
  });

  it("fetches contributor details only when requested", async () => {
    const repositories = [{
      id: 101,
      name: "surface",
      full_name: "benzoic/surface",
      description: null,
      private: false,
      default_branch: "main",
      html_url: "https://github.com/benzoic/surface",
      updated_at: "2026-08-23T10:00:00Z",
      open_issues_count: 0,
      language: "TypeScript",
      owner: { login: "benzoic" },
    }];
    mockedGithubJson.mockImplementation(async (_integration, url) => (
      url.includes("/contributors?")
        ? [{ login: "octocat", avatar_url: null }]
        : repositories
    ) as never);

    await getRepositories(integration);
    expect(mockedGithubJson).toHaveBeenCalledTimes(1);

    await getRepositories(integration, { includeContributors: true });
    expect(mockedGithubJson).toHaveBeenCalledTimes(3);
  });

  it("normalizes multiple pull requests into SurfacePullRequest values", async () => {
    mockedGithubJson.mockResolvedValue({
      items: [
        {
          id: 201,
          number: 12,
          title: "Improve authentication",
          state: "open",
          html_url: "https://github.com/benzoic/surface/pull/12",
          user: { login: "octocat" },
          repository_url: "https://api.github.com/repos/benzoic/surface",
          draft: false,
          created_at: "2026-08-20T10:00:00Z",
          updated_at: "2026-08-23T10:00:00Z",
          closed_at: null,
          labels: [{ name: "security" }],
          pull_request: { url: "https://api.github.com/repos/benzoic/surface/pulls/12" },
        },
        {
          id: 202,
          number: 13,
          title: "Update docs",
          state: "closed",
          html_url: "https://github.com/benzoic/docs/pull/13",
          user: null,
          repository_url: "https://api.github.com/repos/benzoic/docs",
          draft: true,
          created_at: "2026-08-19T10:00:00Z",
          updated_at: "2026-08-22T10:00:00Z",
          closed_at: "2026-08-22T12:00:00Z",
          labels: [],
          pull_request: { url: "https://api.github.com/repos/benzoic/docs/pulls/13" },
        },
      ],
    });

    await expect(getPullRequests(integration, "octocat")).resolves.toEqual([
      {
        id: "201",
        number: 12,
        title: "Improve authentication",
        repositoryOwner: "benzoic",
        repositoryName: "surface",
        repositoryFullName: "benzoic/surface",
        author: "octocat",
        state: "open",
        isDraft: false,
        createdAt: "2026-08-20T10:00:00Z",
        updatedAt: "2026-08-23T10:00:00Z",
        closedAt: null,
        url: "https://github.com/benzoic/surface/pull/12",
        labels: ["security"],
      },
      {
        id: "202",
        number: 13,
        title: "Update docs",
        repositoryOwner: "benzoic",
        repositoryName: "docs",
        repositoryFullName: "benzoic/docs",
        author: null,
        state: "closed",
        isDraft: true,
        createdAt: "2026-08-19T10:00:00Z",
        updatedAt: "2026-08-22T10:00:00Z",
        closedAt: "2026-08-22T12:00:00Z",
        url: "https://github.com/benzoic/docs/pull/13",
        labels: [],
      },
    ]);
  });

  it("rejects malformed pull request responses and safely propagates API failures", async () => {
    mockedGithubJson.mockResolvedValue({ items: "invalid" });
    await expect(getPullRequests(integration, "octocat")).rejects.toThrow("invalid pull request search response");

    mockedGithubJson.mockRejectedValue(new GitHubApiError(403, false));
    await expect(getPullRequests(integration, "octocat")).rejects.toMatchObject({ status: 403 });
  });

  it("preserves GitHub API errors for repository callers", async () => {
    mockedGithubJson.mockRejectedValue(new GitHubApiError(500, false));
    await expect(getRepositories(integration)).rejects.toMatchObject({ status: 500 });
  });
});