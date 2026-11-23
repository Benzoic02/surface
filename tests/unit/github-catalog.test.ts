import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAuthenticatedGitHubIntegrations, getCurrentGitHubUser } from "@/lib/github/service";
import { getAuthenticatedGitHubData, getAuthenticatedSearchCatalog } from "@/lib/github/catalog";
import { getPullRequests } from "@/lib/pull-requests/service";
import { getRepositories } from "@/lib/repositories/service";
import { searchCatalog } from "@/lib/search/match";
import type { SearchCatalog } from "@/lib/search/types";

const { mockedSyncCatalog, mockedCreateAdminClient } = vi.hoisted(() => ({
  mockedSyncCatalog: vi.fn(),
  mockedCreateAdminClient: vi.fn(),
}));

vi.mock("@/lib/github/service", () => ({
  getAuthenticatedGitHubIntegrations: vi.fn(),
  getCurrentGitHubUser: vi.fn(),
}));
vi.mock("@/lib/repositories/service", () => ({ getRepositories: vi.fn() }));
vi.mock("@/lib/pull-requests/service", () => ({ getPullRequests: vi.fn() }));
vi.mock("@/lib/persistence/sync", () => ({ syncRepositoryCatalog: mockedSyncCatalog }));
vi.mock("@/lib/supabase/server", () => ({ createAdminClient: mockedCreateAdminClient }));

const mockedIntegrations = vi.mocked(getAuthenticatedGitHubIntegrations);
const mockedGithubUser = vi.mocked(getCurrentGitHubUser);
const mockedRepositories = vi.mocked(getRepositories);
const mockedPullRequests = vi.mocked(getPullRequests);

describe("authenticated search catalog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedSyncCatalog.mockResolvedValue({ repositories: [], pullRequests: [] });
  });

  it("aggregates active repositories from multiple GitHub App installations", async () => {
    const repositoryOne = {
      id: "1",
      owner: "acme",
      name: "api",
      fullName: "acme/api",
      description: null,
      isPrivate: true,
      defaultBranch: "main",
      url: "https://github.com/acme/api",
      updatedAt: "2026-08-23T10:00:00Z",
      openIssuesCount: 0,
      language: "TypeScript",
    };
    const repositoryTwo = { ...repositoryOne, id: "2", name: "web", fullName: "acme/web" };
    const pullRequestOne = {
      id: "pr-1",
      number: 1,
      title: "API change",
      repositoryOwner: "acme",
      repositoryName: "api",
      repositoryFullName: "acme/api",
      author: "octocat",
      state: "open" as const,
      isDraft: false,
      createdAt: "2026-08-23T09:00:00Z",
      updatedAt: "2026-08-23T10:00:00Z",
      closedAt: null,
      url: "https://github.com/acme/api/pull/1",
      labels: [],
    };
    const pullRequestTwo = {
      ...pullRequestOne,
      id: "pr-2",
      repositoryName: "web",
      repositoryFullName: "acme/web",
      title: "Web change",
    };
    const installations = [
      { userId: "catalog-user", providerToken: "token-one", githubLogin: "acme", installationId: 10 },
      { userId: "catalog-user", providerToken: "token-two", githubLogin: "acme", installationId: 20 },
    ];
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: installations });
    mockedRepositories.mockResolvedValue([repositoryOne, repositoryTwo]);
    mockedPullRequests.mockResolvedValue([pullRequestOne, pullRequestTwo]);
    mockedCreateAdminClient.mockReturnValue({
      from(table: string) {
        let installationId: number | null = null;
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((column: string, value: string | number) => {
            if (column === "github_installation_id") installationId = Number(value);
            return query;
          }),
          not: vi.fn(() => query),
          then(resolve: (result: { data: unknown[]; error: null }) => unknown) {
            const data = table === "repositories"
              ? [
                { github_repository_id: 1, full_name: "acme/api" },
                { github_repository_id: 2, full_name: "acme/web" },
              ]
              : installationId === 10
                ? [{ github_repository_id: 1 }]
                : [{ github_repository_id: 2 }];
            return Promise.resolve({ data, error: null }).then(resolve);
          },
        };
        return query;
      },
    } as never);

    const result = await getAuthenticatedGitHubData();

    expect(result).toMatchObject({
      ok: true,
      data: {
        repositories: [{ id: "1" }, { id: "2" }],
        pullRequests: [{ repositoryFullName: "acme/api" }, { repositoryFullName: "acme/web" }],
      },
    });
    expect(mockedSyncCatalog).toHaveBeenCalledTimes(1);
  });

  it("contains real repositories and pull requests while leaving reports empty", async () => {
    const integration = { userId: "catalog-user-1", providerToken: "server-only-test-token" };
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: [integration] });
    mockedGithubUser.mockResolvedValue({ login: "octocat" });
    mockedRepositories.mockResolvedValue([
      {
        id: "repo-1",
        owner: "benzoic",
        name: "surface",
        fullName: "benzoic/surface",
        description: "Surface repository",
        isPrivate: true,
        defaultBranch: "main",
        url: "https://github.com/benzoic/surface",
        updatedAt: "2026-08-23T10:00:00Z",
        openIssuesCount: 0,
        language: "TypeScript",
      },
    ]);
    mockedPullRequests.mockResolvedValue([
      {
        id: "pr-1",
        number: 42,
        title: "Improve catalog coverage",
        repositoryOwner: "benzoic",
        repositoryName: "surface",
        repositoryFullName: "benzoic/surface",
        author: "octocat",
        state: "open",
        isDraft: false,
        createdAt: "2026-08-23T09:00:00Z",
        updatedAt: "2026-08-23T10:00:00Z",
        closedAt: null,
        url: "https://github.com/benzoic/surface/pull/42",
        labels: [],
      },
    ]);

    const result = await getAuthenticatedSearchCatalog();

    expect(mockedSyncCatalog).toHaveBeenCalledWith("catalog-user-1", expect.any(Array), expect.any(Array));

    expect(result).toEqual({
      ok: true,
      catalog: {
        repositories: [{
          id: "repo-repo-1",
          name: "surface",
          owner: "benzoic",
          fullName: "benzoic/surface",
          description: "Surface repository",
          href: "/repositories?repo=benzoic%2Fsurface",
        }],
        pullRequests: [{
          id: "pr-pr-1",
          number: 42,
          title: "Improve catalog coverage",
          repositoryName: "surface",
          repositoryFullName: "benzoic/surface",
          author: "octocat",
          branch: null,
          status: "open",
          reviewState: null,
          href: "/reports/benzoic/surface/42",
        }],
        reports: [],
        github: { available: true, reason: "ok" },
      },
    });

    const catalogJson = JSON.stringify(result);
    expect(catalogJson).not.toContain("server-only-test-token");
    expect(catalogJson).not.toContain("api-server");
    expect(catalogJson).not.toContain("Authentication Middleware");
  });

  it("keeps GitHub catalog data when persistence synchronization fails", async () => {
    const integration = { userId: "catalog-user-persistence-error", providerToken: "server-only-test-token" };
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: [integration] });
    mockedGithubUser.mockResolvedValue({ login: "octocat" });
    mockedRepositories.mockResolvedValue([{
      id: "repo-1",
      owner: "benzoic",
      name: "surface",
      fullName: "benzoic/surface",
      description: null,
      isPrivate: true,
      defaultBranch: "main",
      url: "https://github.com/benzoic/surface",
      updatedAt: "2026-08-23T10:00:00Z",
      openIssuesCount: 0,
      language: "TypeScript",
    }]);
    mockedPullRequests.mockResolvedValue([]);
    mockedSyncCatalog.mockRejectedValue(new Error("RLS rejected write"));

    const result = await getAuthenticatedSearchCatalog();

    expect(result).toMatchObject({ ok: true, catalog: { github: { available: true }, repositories: [{ fullName: "benzoic/surface" }] } });
  });

  it("keeps GitHub pull requests when PR persistence fails", async () => {
    const integration = { userId: "catalog-user-pr-persistence-error", providerToken: "server-only-test-token" };
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: [integration] });
    mockedGithubUser.mockResolvedValue({ login: "octocat" });
    mockedRepositories.mockResolvedValue([]);
    mockedPullRequests.mockResolvedValue([{
      id: "pr-1",
      number: 42,
      title: "Persist this later",
      repositoryOwner: "benzoic",
      repositoryName: "surface",
      repositoryFullName: "benzoic/surface",
      author: "octocat",
      state: "open",
      isDraft: false,
      createdAt: "2026-08-23T09:00:00Z",
      updatedAt: "2026-08-23T10:00:00Z",
      closedAt: null,
      url: "https://github.com/benzoic/surface/pull/42",
      labels: [],
    }]);
    mockedSyncCatalog.mockRejectedValue(new Error("PR persistence failed"));

    const result = await getAuthenticatedSearchCatalog();

    expect(result).toMatchObject({ ok: true, catalog: { github: { available: true }, pullRequests: [{ number: 42 }] } });
  });

  it("keeps dashboard GitHub data when catalog persistence is unavailable", async () => {
    const integration = { userId: "dashboard-user-persistence-error", providerToken: "server-only-test-token" };
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: [integration] });
    mockedGithubUser.mockResolvedValue({ login: "octocat" });
    mockedRepositories.mockResolvedValue([{
      id: "repo-1",
      owner: "benzoic",
      name: "surface",
      fullName: "benzoic/surface",
      description: null,
      isPrivate: false,
      defaultBranch: "main",
      url: "https://github.com/benzoic/surface",
      updatedAt: "2026-08-23T10:00:00Z",
      openIssuesCount: 0,
      language: null,
    }]);
    mockedPullRequests.mockResolvedValue([]);
    mockedSyncCatalog.mockRejectedValue(new Error("Supabase unavailable"));

    const result = await getAuthenticatedGitHubData();

    expect(result).toMatchObject({ ok: true, data: { github: { available: true }, repositories: [{ fullName: "benzoic/surface" }] } });
  });

  it("returns unauthorized when there are no active GitHub installations", async () => {
    mockedIntegrations.mockResolvedValue({ ok: false, reason: "installation_missing" });

    await expect(getAuthenticatedSearchCatalog()).resolves.toEqual({ ok: false, status: 401 });
    expect(mockedRepositories).not.toHaveBeenCalled();
  });

  it("returns unauthorized when GitHub rejects an expired credential", async () => {
    mockedIntegrations.mockResolvedValue({
      ok: true,
      integrations: [{ userId: "expired-user", providerToken: "expired-token" }],
    });
    mockedGithubUser.mockRejectedValue({ status: 401, message: "Bad credentials" });

    await expect(getAuthenticatedGitHubData()).resolves.toMatchObject({
      ok: false,
      status: 401,
      data: { github: { available: false, reason: "no_token" } },
    });
    await expect(getAuthenticatedSearchCatalog()).resolves.toEqual({ ok: false, status: 401 });
  });

  it("returns unauthorized for an unauthenticated session", async () => {
    mockedIntegrations.mockResolvedValue({ ok: false, reason: "unauthenticated" });

    await expect(getAuthenticatedSearchCatalog()).resolves.toEqual({ ok: false, status: 401 });
  });

  it("returns an unavailable catalog when GitHub data fails", async () => {
    const integration = { userId: "catalog-user-error", providerToken: "test-token" };
    mockedIntegrations.mockResolvedValue({ ok: true, integrations: [integration] });
    mockedGithubUser.mockRejectedValue(new Error("GitHub unavailable"));

    await expect(getAuthenticatedSearchCatalog()).resolves.toEqual({
      ok: true,
      catalog: { pullRequests: [], repositories: [], reports: [], github: { available: false, reason: "github_error" } },
    });
  });

  it("searches known real repository and pull request entries", () => {
    const catalog: SearchCatalog = {
      repositories: [{ id: "repo-1", name: "surface", owner: "benzoic", fullName: "benzoic/surface", description: "Surface repository", href: "/repositories?repo=benzoic%2Fsurface" }],
      pullRequests: [{ id: "pr-1", number: 42, title: "Improve catalog coverage", repositoryName: "surface", repositoryFullName: "benzoic/surface", author: "octocat", branch: null, status: "open", reviewState: null, href: "/reports/benzoic/surface/42" }],
      reports: [],
      github: { available: true, reason: "ok" },
    };
    const result = searchCatalog(catalog, "surface");

    expect(result.repositories[0]?.title).toBe("surface");
    expect(result.pullRequests[0]?.title).toBe("Improve catalog coverage");
    expect(result.reports).toHaveLength(0);
  });

  it("still returns matching static page metadata", () => {
    const result = searchCatalog({ repositories: [], pullRequests: [], reports: [], github: { available: true, reason: "ok" } }, "repositories");

    expect(result.pages.some((page) => page.title === "Repositories")).toBe(true);
  });
});