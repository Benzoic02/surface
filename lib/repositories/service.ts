import "server-only";

import { githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import type { GitHubRepositoryResponse, SurfaceRepository, SurfaceRepositoryContributor } from "@/lib/github/types";

function normalizeRepository(repository: GitHubRepositoryResponse): SurfaceRepository {
  const [fallbackOwner = ""] = repository.full_name.split("/");

  return {
    id: String(repository.id),
    owner: repository.owner?.login ?? fallbackOwner,
    name: repository.name,
    fullName: repository.full_name,
    description: repository.description,
    isPrivate: repository.private,
    defaultBranch: repository.default_branch,
    url: repository.html_url,
    updatedAt: repository.updated_at,
    openIssuesCount: repository.open_issues_count,
    language: repository.language,
  };
}

async function getRepositoryContributors(
  integration: AuthenticatedGitHubIntegration,
  repository: GitHubRepositoryResponse,
): Promise<SurfaceRepositoryContributor[]> {
  try {
    const contributors = await githubJson<Array<{ login: string; avatar_url: string | null }>>(
      integration,
      `https://api.github.com/repos/${repository.full_name}/contributors?per_page=5`,
    );

    if (!Array.isArray(contributors)) {
      return [];
    }

    return contributors
      .filter((contributor) => contributor.login)
      .map((contributor) => ({
        login: contributor.login,
        avatarUrl: contributor.avatar_url,
      }))
      .slice(0, 4);
  } catch {
    return [];
  }
}

export async function getRepositories(
  integration: AuthenticatedGitHubIntegration,
): Promise<SurfaceRepository[]> {
  const repositories = await githubJson<GitHubRepositoryResponse[]>(
    integration,
    "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member",
  );

  if (!Array.isArray(repositories)) {
    throw new Error("GitHub returned an invalid repository response");
  }

  const results = await Promise.all(
    repositories.map(async (repository) => {
      const normalized = normalizeRepository(repository);
      const contributors = await getRepositoryContributors(integration, repository);
      if (contributors.length > 0) {
        normalized.contributors = contributors;
      }
      return normalized;
    }),
  );

  return results;
}