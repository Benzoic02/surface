import { describe, expect, it } from "vitest";
import { scopeRepositoryData } from "@/lib/repositories/context";
import type { AuthenticatedGitHubData } from "@/lib/github/catalog";

const data: AuthenticatedGitHubData = {
  repositories: [
    {
      id: "1",
      owner: "acme",
      name: "api",
      fullName: "acme/api",
      description: null,
      isPrivate: true,
      defaultBranch: "main",
      url: "https://github.com/acme/api",
      updatedAt: "2026-09-01T00:00:00Z",
      openIssuesCount: 0,
      language: "TypeScript",
    },
    {
      id: "2",
      owner: "acme",
      name: "web",
      fullName: "acme/web",
      description: null,
      isPrivate: false,
      defaultBranch: "main",
      url: "https://github.com/acme/web",
      updatedAt: "2026-09-01T00:00:00Z",
      openIssuesCount: 0,
      language: "TypeScript",
    },
  ],
  pullRequests: [
    {
      id: "101",
      number: 1,
      title: "API change",
      repositoryOwner: "acme",
      repositoryName: "api",
      repositoryFullName: "acme/api",
      author: "dev",
      state: "open",
      isDraft: false,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
      closedAt: null,
      url: "https://github.com/acme/api/pull/1",
      labels: [],
    },
    {
      id: "102",
      number: 2,
      title: "Web change",
      repositoryOwner: "acme",
      repositoryName: "web",
      repositoryFullName: "acme/web",
      author: "dev",
      state: "open",
      isDraft: false,
      createdAt: "2026-09-01T00:00:00Z",
      updatedAt: "2026-09-01T00:00:00Z",
      closedAt: null,
      url: "https://github.com/acme/web/pull/2",
      labels: [],
    },
  ],
  github: { available: true, reason: "ok" },
};

describe("repository context", () => {
  it("scopes repositories and pull requests to the selected canonical repository", () => {
    const scoped = scopeRepositoryData(data, data.repositories[0]);

    expect(scoped.repositories.map((repository) => repository.fullName)).toEqual(["acme/api"]);
    expect(scoped.pullRequests.map((pullRequest) => pullRequest.repositoryFullName)).toEqual(["acme/api"]);
  });

  it("preserves the aggregate catalog when there is no valid selection", () => {
    expect(scopeRepositoryData(data, null)).toBe(data);
  });
});
