import "server-only";

import {
  getAuthenticatedGitHubIntegrations,
  getCurrentGitHubUser,
  type AuthenticatedGitHubIntegration,
} from "@/lib/github/service";
import { buildReportHref } from "@/lib/github/report-href";
import { getPullRequests } from "@/lib/pull-requests/service";
import { getRepositories } from "@/lib/repositories/service";
import type { SearchCatalog, SearchPullRequest, SearchRepository } from "@/lib/search/types";
import type { SurfacePullRequest, SurfaceRepository } from "@/lib/github/types";
import { syncRepositoryCatalog } from "@/lib/persistence/sync";
import { createAdminClient } from "@/lib/supabase/server";

const CACHE_TTL_MS = 60_000;
const catalogCache = new Map<string, { expiresAt: number; catalog: SearchCatalog }>();

export type AuthenticatedGitHubData = {
  repositories: SurfaceRepository[];
  pullRequests: SurfacePullRequest[];
  github: SearchCatalog["github"];
};

function isGitHubAuthenticationError(error: unknown) {
  return typeof error === "object" && error !== null && "status" in error && error.status === 401;
}

function emptyGitHubData(reason: SearchCatalog["github"]["reason"]): AuthenticatedGitHubData {
  return {
    repositories: [],
    pullRequests: [],
    github: { available: false, reason },
  };
}

function mapRepositories(repos: SurfaceRepository[]): SearchRepository[] {
  return repos.map((repo) => {
    return {
      id: `repo-${repo.id}`,
      name: repo.name,
      owner: repo.owner,
      fullName: repo.fullName,
      description: repo.description,
      href: `/repositories?repo=${encodeURIComponent(repo.fullName)}`,
    };
  });
}

function mapPullRequests(items: SurfacePullRequest[]): SearchPullRequest[] {
  return items.map((item) => {
    const status = item.isDraft ? "draft" : item.state;

    return {
      id: `pr-${item.id}`,
      number: item.number,
      title: item.title,
      repositoryName: item.repositoryName,
      repositoryFullName: item.repositoryFullName,
      author: item.author,
      branch: null,
      status,
      reviewState: null,
      href: buildReportHref(item),
    };
  });
}

async function fetchGitHubData(
  integration: AuthenticatedGitHubIntegration,
  options: { includeContributors?: boolean } = {},
): Promise<AuthenticatedGitHubData> {
  const githubLogin = integration.githubLogin ?? (await getCurrentGitHubUser(integration)).login;
  const [repositories, pullRequests] = await Promise.all([
    getRepositories(integration, options),
    getPullRequests(integration, githubLogin),
  ]);

  let visibleRepositories = repositories;
  let visiblePullRequests = pullRequests;
  if (integration.installationId) {
    const admin = createAdminClient();
    const { data: activeRows, error: activeError } = await admin
      .from("repositories")
      .select("github_repository_id, full_name")
      .eq("user_id", integration.userId)
      .eq("is_active", true)
      .eq("github_access_status", "connected")
      .not("github_verified_at", "is", null);
    if (activeError) throw new Error("Active repository lookup failed");
    const { data: installationLinks, error: linkError } = await admin
      .from("github_installation_repositories")
      .select("github_repository_id")
      .eq("user_id", integration.userId)
      .eq("github_installation_id", integration.installationId);
    if (linkError) throw new Error("Installation repository lookup failed");

    const linkedIds = new Set((installationLinks ?? []).map((row) => Number(row.github_repository_id)));
    const activeRowsForInstallation = (activeRows ?? []).filter((row) =>
      linkedIds.has(Number(row.github_repository_id)),
    );
    const activeIds = new Set(activeRowsForInstallation.map((row) => String(row.github_repository_id)));
    const activeNames = new Set(activeRowsForInstallation.map((row) => row.full_name));
    visibleRepositories = repositories.filter((repository) => activeIds.has(repository.id));
    visiblePullRequests = pullRequests.filter((pullRequest) => activeNames.has(pullRequest.repositoryFullName));
  }

  return {
    repositories: visibleRepositories,
    pullRequests: visiblePullRequests,
    github: { available: true, reason: "ok" },
  };
}

async function fetchGitHubDataForIntegrations(
  integrations: AuthenticatedGitHubIntegration[],
  options: { includeContributors?: boolean } = {},
): Promise<AuthenticatedGitHubData> {
  const results = await Promise.all(
    integrations.map((integration) => fetchGitHubData(integration, options)),
  );
  const repositoriesById = new Map<string, SurfaceRepository>();
  const pullRequestsById = new Map<string, SurfacePullRequest>();
  for (const result of results) {
    for (const repository of result.repositories) {
      repositoriesById.set(repository.id, repository);
    }
    for (const pullRequest of result.pullRequests) {
      pullRequestsById.set(`${pullRequest.repositoryFullName}#${pullRequest.number}`, pullRequest);
    }
  }
  const repositories = Array.from(repositoriesById.values());
  const pullRequests = Array.from(pullRequestsById.values());

  try {
    await syncRepositoryCatalog(integrations[0].userId, repositories, pullRequests);
  } catch (error) {
    console.warn("Surface catalog synchronization failed", {
      userId: integrations[0].userId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
  }

  return {
    repositories,
    pullRequests,
    github: { available: true, reason: "ok" },
  };
}

export async function getAuthenticatedGitHubData(
  options: { includeContributors?: boolean } = {},
): Promise<
  | { ok: true; data: AuthenticatedGitHubData }
  | { ok: false; status: 401 | 500; data: AuthenticatedGitHubData }
> {
  const integrationResult = await getAuthenticatedGitHubIntegrations();

  if (!integrationResult.ok && integrationResult.reason === "unauthenticated") {
    return {
      ok: false,
      status: 401,
      data: emptyGitHubData(null),
    };
  }

  if (!integrationResult.ok) {
    return {
      ok: false,
      status: 401,
      data: emptyGitHubData("no_token"),
    };
  }

  try {
    const data = await fetchGitHubDataForIntegrations(integrationResult.integrations, options);
    return { ok: true, data };
  } catch (error) {
    if (isGitHubAuthenticationError(error)) {
      return {
        ok: false,
        status: 401,
        data: emptyGitHubData("no_token"),
      };
    }

    return {
      ok: false,
      status: 500,
      data: emptyGitHubData("github_error"),
    };
  }
}

export async function getAuthenticatedSearchCatalog(): Promise<
  | { ok: true; catalog: SearchCatalog }
  | { ok: false; status: 401 | 500 }
> {
  const integrationResult = await getAuthenticatedGitHubIntegrations();
  if (!integrationResult.ok && integrationResult.reason === "unauthenticated") {
    return { ok: false, status: 401 };
  }

  const userId = integrationResult.ok ? integrationResult.integrations[0]?.userId ?? null : null;
  const cached = userId ? catalogCache.get(userId) : null;
  if (cached && cached.expiresAt > Date.now()) {
    return { ok: true, catalog: cached.catalog };
  }

  if (!integrationResult.ok) {
    return { ok: false, status: 401 };
  }

  try {
    const data = await fetchGitHubDataForIntegrations(integrationResult.integrations);
    const catalog: SearchCatalog = {
      repositories: mapRepositories(data.repositories),
      pullRequests: mapPullRequests(data.pullRequests),
      reports: [],
      github: data.github,
    };
    catalogCache.set(integrationResult.integrations[0].userId, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      catalog,
    });
    return { ok: true, catalog };
  } catch (error) {
    if (isGitHubAuthenticationError(error)) {
      return { ok: false, status: 401 };
    }

    return {
      ok: true,
      catalog: {
        pullRequests: [],
        repositories: [],
        reports: [],
        github: { available: false, reason: "github_error" },
      },
    };
  }
}
