import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/server";
import { createGitHubAppInstallationAccessToken } from "@/lib/github/installations";
import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";

export type AuthenticatedGitHubIntegration = {
  userId: string;
  providerToken?: string | null;
  githubLogin?: string | null;
  installationId?: number;
  authMode?: "session" | "benchmark-token" | "public";
};

export type AuthenticatedGitHubIntegrationResult =
  | { ok: true; integration: AuthenticatedGitHubIntegration }
  | { ok: false; reason: "unauthenticated" | "no_token" | "missing_token" | "private_repository_requires_authentication" | "rate_limited" | "forbidden" | "installation_missing" | "installation_unavailable" | "installation_token_unavailable" };

export type AuthenticatedGitHubIntegrationsResult =
  | { ok: true; integrations: AuthenticatedGitHubIntegration[] }
  | { ok: false; reason: "unauthenticated" | "installation_missing" | "installation_unavailable" | "installation_token_unavailable" };

export class GitHubApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly isRateLimited: boolean,
    public readonly retryAfterSeconds?: number,
    message?: string,
  ) {
    super(message ?? `GitHub request failed with ${status}`);
  }
}

export function getBenchmarkToken(): string | null {
  const token = process.env.GITHUB_BENCHMARK_TOKEN;
  if (typeof token !== "string") return null;
  const trimmed = token.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function getBenchmarkGitHubIntegration(): Promise<AuthenticatedGitHubIntegrationResult> {
  const benchmarkToken = getBenchmarkToken();

  if (!benchmarkToken) {
    return { ok: false, reason: "missing_token" };
  }

  const integration = {
    userId: "benchmark-token",
    providerToken: benchmarkToken,
    authMode: "benchmark-token" as const,
    toJSON() {
      return {
        userId: this.userId,
        providerToken: "[redacted]",
      };
    },
  } satisfies AuthenticatedGitHubIntegration & { toJSON: () => { userId: string; providerToken: string } };

  return { ok: true, integration };
}

export async function getPublicGitHubIntegration(): Promise<AuthenticatedGitHubIntegrationResult> {
  return {
    ok: true,
    integration: {
      userId: "public-benchmark",
      providerToken: null,
      authMode: "public",
    },
  };
}

export async function getAuthenticatedGitHubIntegration(options?: {
  requireInstallation?: boolean;
  repositoryFullName?: string;
}): Promise<AuthenticatedGitHubIntegrationResult> {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();

  if (error || !userData.user) {
    return { ok: false, reason: "unauthenticated" };
  }

  try {
    const admin = createAdminClient();
    const { data: installations, error: installationError } = await admin
      .from("github_installations")
      .select("github_installation_id, github_account_login, permissions")
      .eq("user_id", userData.user.id)
      .eq("status", "active")
      .order("updated_at", { ascending: false });

    if (installationError) {
      return { ok: false, reason: "installation_unavailable" };
    }

    if (!installations?.length) {
      return { ok: false, reason: "installation_missing" };
    }

    const { data: activeRepositories, error: activeRepositoriesError } = await admin
      .from("repositories")
      .select("github_repository_id")
      .eq("user_id", userData.user.id)
      .eq("is_active", true)
      .eq("github_access_status", "connected")
      .not("github_verified_at", "is", null);
    if (activeRepositoriesError) return { ok: false, reason: "installation_unavailable" };
    const activeRepositoryIds = new Set((activeRepositories ?? [])
      .map((repository) => Number(repository.github_repository_id)));
    if (activeRepositoryIds.size === 0) return { ok: false, reason: "installation_missing" };

    let repositoryScopeIds = Array.from(activeRepositoryIds);
    if (options?.repositoryFullName) {
      const { data: repository, error: repositoryError } = await admin
        .from("repositories")
        .select("github_repository_id")
        .eq("user_id", userData.user.id)
        .eq("full_name", options.repositoryFullName)
        .eq("is_active", true)
        .eq("github_access_status", "connected")
        .not("github_verified_at", "is", null)
        .maybeSingle();

      if (repositoryError) return { ok: false, reason: "installation_unavailable" };
      if (!repository) return { ok: false, reason: "installation_missing" };
      repositoryScopeIds = [Number(repository.github_repository_id)];
    }

    const { data: links, error: linksError } = await admin
      .from("github_installation_repositories")
      .select("github_installation_id, github_repository_id")
      .eq("user_id", userData.user.id)
      .in("github_repository_id", repositoryScopeIds);

    if (linksError) return { ok: false, reason: "installation_unavailable" };
    const activeCount = activeRepositoryIds.size;
    const billing = await getBillingSnapshot(userData.user.id);
    const repositoryLimit = getPlanDefinition(billing.plan).repositoryLimit;
    if (repositoryLimit !== null && activeCount > repositoryLimit) {
      return { ok: false, reason: "installation_missing" };
    }

    const linkedIds = new Set((links ?? []).map((link) => Number(link.github_installation_id)));
    const eligibleInstallations = installations.filter((installation) =>
      linkedIds.has(Number(installation.github_installation_id)),
    );

    if (!eligibleInstallations.length) return { ok: false, reason: "installation_missing" };

    let missingPullRequestPermission = false;
    for (const installation of eligibleInstallations) {
      const permissions = (installation.permissions ?? {}) as Record<string, string>;
      if (permissions.pull_requests !== "read" && permissions.pull_requests !== "write") {
        missingPullRequestPermission = true;
        continue;
      }

      try {
        const installationId = Number(installation.github_installation_id);
        const accessToken = options?.repositoryFullName
          ? await createGitHubAppInstallationAccessToken(installationId, repositoryScopeIds)
          : await createGitHubAppInstallationAccessToken(installationId);
        return {
          ok: true,
          integration: {
            userId: userData.user.id,
            providerToken: accessToken.token,
            githubLogin: installation.github_account_login ?? null,
            installationId,
            authMode: "session",
          },
        };
      } catch {
        continue;
      }
    }

    if (missingPullRequestPermission) return { ok: false, reason: "forbidden" };
    return { ok: false, reason: "installation_token_unavailable" };
  } catch (error) {
    if (options?.requireInstallation) return { ok: false, reason: "installation_unavailable" };
    throw error;
  }
}

export async function getAuthenticatedGitHubIntegrations(): Promise<AuthenticatedGitHubIntegrationsResult> {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();
  if (error || !userData.user) return { ok: false, reason: "unauthenticated" };

  try {
    const admin = createAdminClient();
    const { data: installations, error: installationError } = await admin
      .from("github_installations")
      .select("github_installation_id, github_account_login, permissions")
      .eq("user_id", userData.user.id)
      .eq("status", "active")
      .order("updated_at", { ascending: false });
    if (installationError) return { ok: false, reason: "installation_unavailable" };
    if (!installations?.length) return { ok: false, reason: "installation_missing" };

    const { data: activeRepositories, error: activeRepositoriesError } = await admin
      .from("repositories")
      .select("github_repository_id")
      .eq("user_id", userData.user.id)
      .eq("is_active", true)
      .eq("github_access_status", "connected")
      .not("github_verified_at", "is", null);
    if (activeRepositoriesError) return { ok: false, reason: "installation_unavailable" };

    const activeRepositoryIds = new Set((activeRepositories ?? [])
      .map((repository) => Number(repository.github_repository_id)));
    if (activeRepositoryIds.size === 0) return { ok: false, reason: "installation_missing" };

    let billing;
    try {
      billing = await getBillingSnapshot(userData.user.id);
    } catch {
      return { ok: false, reason: "installation_unavailable" };
    }
    const repositoryLimit = getPlanDefinition(billing.plan).repositoryLimit;
    if (repositoryLimit !== null && activeRepositoryIds.size > repositoryLimit) {
      return { ok: false, reason: "installation_missing" };
    }

    const { data: links, error: linksError } = await admin
      .from("github_installation_repositories")
      .select("github_installation_id, github_repository_id")
      .eq("user_id", userData.user.id)
      .in("github_repository_id", Array.from(activeRepositoryIds));
    if (linksError) return { ok: false, reason: "installation_unavailable" };

    const eligibleInstallations = installations.flatMap((installation) => {
      const installationId = Number(installation.github_installation_id);
      const repositoryIds = Array.from(new Set((links ?? [])
        .filter((link) =>
          Number(link.github_installation_id) === installationId &&
          activeRepositoryIds.has(Number(link.github_repository_id)),
        )
        .map((link) => Number(link.github_repository_id))));
      const permissions = (installation.permissions ?? {}) as Record<string, string>;
      if (repositoryIds.length === 0 || (permissions.pull_requests !== "read" && permissions.pull_requests !== "write")) {
        return [];
      }

      return [{ installation, installationId }];
    });
    if (eligibleInstallations.length === 0) return { ok: false, reason: "installation_missing" };

    let integrations: AuthenticatedGitHubIntegration[];
    try {
      integrations = await Promise.all(eligibleInstallations.map(async ({ installation, installationId }) => {
        const accessToken = await createGitHubAppInstallationAccessToken(installationId);
        return {
          userId: userData.user.id,
          providerToken: accessToken.token,
          githubLogin: installation.github_account_login ?? null,
          installationId,
          authMode: "session" as const,
        };
      }));
    } catch {
      return { ok: false, reason: "installation_token_unavailable" };
    }

    return { ok: true, integrations };
  } catch {
    return { ok: false, reason: "installation_unavailable" };
  }
}

export async function githubJson<T>(
  integration: AuthenticatedGitHubIntegration,
  url: string,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "surface-app",
  };

  if (integration.providerToken) {
    headers.Authorization = `Bearer ${integration.providerToken}`;
  }

  const response = await fetch(url, {
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    let retryAfterSeconds: number | undefined;
    const retryAfterRaw = response.headers.get("retry-after");
    if (retryAfterRaw) {
      const retryAfterValue = Number.parseInt(retryAfterRaw, 10);
      if (Number.isFinite(retryAfterValue)) {
        retryAfterSeconds = retryAfterValue;
      }
    }

    const resetRaw = response.headers.get("x-ratelimit-reset");
    if (!retryAfterSeconds && resetRaw) {
      const resetValue = Number.parseInt(resetRaw, 10);
      if (Number.isFinite(resetValue)) {
        retryAfterSeconds = Math.max(0, resetValue - Math.floor(Date.now() / 1000));
      }
    }

    let message: string | undefined;
    let payload: { message?: string } | undefined;
    try {
      payload = await response.clone().json() as { message?: string };
      if (typeof payload?.message === "string" && payload.message.trim().length > 0) {
        message = payload.message;
      }
    } catch {
      // Ignore invalid JSON payloads and fall back to status text.
    }

    const rateLimitMessage = message?.toLowerCase().includes("rate limit exceeded") ?? false;
    const isRateLimited = response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0" || rateLimitMessage;

    throw new GitHubApiError(
      response.status,
      isRateLimited,
      retryAfterSeconds,
      message,
    );
  }

  return (await response.json()) as T;
}

export async function getCurrentGitHubUser(integration: AuthenticatedGitHubIntegration) {
  return githubJson<{ login: string }>(integration, "https://api.github.com/user");
}