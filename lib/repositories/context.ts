import "server-only";

import { cookies } from "next/headers";
import type { AuthenticatedGitHubData } from "@/lib/github/catalog";
import type { SurfaceRepository } from "@/lib/github/types";
import { REPOSITORY_CONTEXT_COOKIE } from "@/lib/repositories/context-constants";

export { REPOSITORY_CONTEXT_COOKIE } from "@/lib/repositories/context-constants";

export type RepositoryContext = {
  selectedRepository: SurfaceRepository | null;
  data: AuthenticatedGitHubData;
};

export function scopeRepositoryData(
  data: AuthenticatedGitHubData,
  selectedRepository: SurfaceRepository | null,
): AuthenticatedGitHubData {
  if (!selectedRepository) return data;

  return {
    ...data,
    repositories: data.repositories.filter((repository) => repository.fullName === selectedRepository.fullName),
    pullRequests: data.pullRequests.filter((pullRequest) => pullRequest.repositoryFullName === selectedRepository.fullName),
  };
}

export async function resolveRepositoryContext(
  data: AuthenticatedGitHubData,
  requestedRepository?: string | null,
): Promise<RepositoryContext> {
  const cookieStore = await cookies();
  const candidate = requestedRepository?.trim() || cookieStore.get(REPOSITORY_CONTEXT_COOKIE)?.value || null;
  const selectedRepository = candidate
    ? data.repositories.find((repository) => repository.fullName === candidate) ?? null
    : null;

  if (!selectedRepository) {
    return { selectedRepository: null, data };
  }

  return {
    selectedRepository,
    data: scopeRepositoryData(data, selectedRepository),
  };
}
