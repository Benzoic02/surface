import "server-only";

import { githubJson, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import type { GitHubRepositoryResponse, SurfaceRepository } from "@/lib/github/types";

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

  return repositories.map(normalizeRepository);
}