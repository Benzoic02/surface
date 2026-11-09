import "server-only";

import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";
import { createAdminClient } from "@/lib/supabase/server";

export type OnboardingRepository = {
  id: string;
  githubRepositoryId: number;
  fullName: string;
  isPrivate: boolean;
  active: boolean;
  installationId: number;
  installationLogin: string;
  installationType: string | null;
  permissions: Record<string, string>;
};

function hasPullRequestReadPermission(permissions: Record<string, string> | null) {
  return permissions?.pull_requests === "read" || permissions?.pull_requests === "write";
}

export async function getOnboardingRepositories(userId: string): Promise<OnboardingRepository[]> {
  const admin = createAdminClient();
  const { data: installations, error: installationError } = await admin
    .from("github_installations")
    .select("github_installation_id, github_account_login, github_account_type, permissions")
    .eq("user_id", userId)
    .eq("status", "active");

  if (installationError) {
    throw new Error("GitHub installation lookup failed");
  }

  if (!installations?.length) return [];

  const installationIds = installations.map((installation) => Number(installation.github_installation_id));
  const { data: links, error: linksError } = await admin
    .from("github_installation_repositories")
    .select("github_installation_id, github_repository_id")
    .eq("user_id", userId)
    .in("github_installation_id", installationIds);

  if (linksError) {
    throw new Error("Installed repository lookup failed");
  }

  if (!links?.length) return [];

  const repositoryIds = Array.from(new Set(links.map((link) => Number(link.github_repository_id))));
  const { data: repositories, error: repositoryError } = await admin
    .from("repositories")
    .select("id, github_repository_id, full_name, private, is_active, github_access_status, github_verified_at")
    .eq("user_id", userId)
    .in("github_repository_id", repositoryIds);

  if (repositoryError) {
    throw new Error("Repository lookup failed");
  }

  const installationById = new Map(installations.map((installation) => [
    Number(installation.github_installation_id),
    installation,
  ]));
  const repositoryById = new Map((repositories ?? []).map((repository) => [
    Number(repository.github_repository_id),
    repository,
  ]));

  return links.flatMap((link) => {
    const repositoryId = Number(link.github_repository_id);
    const repository = repositoryById.get(repositoryId);
    const installationId = Number(link.github_installation_id);
    const installation = installationById.get(installationId);

    if (!repository || !installation) return [];
    return [{
      id: repository.id,
      githubRepositoryId: repositoryId,
      fullName: repository.full_name,
      isPrivate: repository.private,
      active: repository.is_active && repository.github_access_status === "connected" && Boolean(repository.github_verified_at),
      installationId,
      installationLogin: installation.github_account_login ?? "",
      installationType: installation.github_account_type ?? null,
      permissions: (installation.permissions ?? {}) as Record<string, string>,
    }];
  });
}

export async function getOnboardingStatus(userId: string) {
  const [repositories, billing] = await Promise.all([
    getOnboardingRepositories(userId),
    getBillingSnapshot(userId),
  ]);
  const limit = getPlanDefinition(billing.plan).repositoryLimit;
  const activeMappings = repositories.filter((repository) => repository.active);
  const activeRepositoryIds = new Set(activeMappings.map((repository) => repository.githubRepositoryId));
  const permissionReady = Array.from(activeRepositoryIds).every((repositoryId) =>
    activeMappings.some((repository) =>
      repository.githubRepositoryId === repositoryId && hasPullRequestReadPermission(repository.permissions),
    ),
  );
  const activeRepositories = Array.from(new Map(activeMappings.map((repository) => [
    repository.githubRepositoryId,
    repository,
  ])).values());
  const withinLimit = limit === null || activeRepositories.length <= limit;

  return {
    complete: activeRepositories.length > 0 && permissionReady && withinLimit,
    repositories,
    activeRepositories,
    plan: billing.plan,
    limit,
    installationCount: new Set(repositories.map((repository) => repository.installationId)).size,
    hasRequiredPermissions: repositories.some((repository) => hasPullRequestReadPermission(repository.permissions)),
  };
}

export function hasRequiredGitHubAppPermissions(permissions: Record<string, string> | null | undefined) {
  return hasPullRequestReadPermission(permissions ?? null);
}
