import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/server";
import { createGitHubAppInstallationAccessToken } from "@/lib/github/installations";

export type AuthenticatedGitHubIntegration = {
  userId: string;
  providerToken?: string | null;
  githubLogin?: string | null;
  authMode?: "session" | "benchmark-token" | "public";
};

export type AuthenticatedGitHubIntegrationResult =
  | { ok: true; integration: AuthenticatedGitHubIntegration }
  | { ok: false; reason: "unauthenticated" | "no_token" | "missing_token" | "private_repository_requires_authentication" | "rate_limited" | "forbidden" | "installation_missing" | "installation_unavailable" | "installation_token_unavailable" };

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

export async function getAuthenticatedGitHubIntegration(options?: { requireInstallation?: boolean }): Promise<AuthenticatedGitHubIntegrationResult> {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();

  if (error || !userData.user) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const providerToken = sessionData.session?.provider_token ?? null;

  try {
    const admin = options?.requireInstallation ? createAdminClient() : supabase;
    const { data: installation, error: installationError } = await admin
      .from("github_installations")
      .select("github_installation_id, github_account_login")
      .eq("user_id", userData.user.id)
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (installationError) {
      if (options?.requireInstallation) return { ok: false, reason: "installation_unavailable" };
      throw installationError;
    }

    if (installation?.github_installation_id) {
      try {
        const accessToken = await createGitHubAppInstallationAccessToken(Number(installation.github_installation_id));
        return {
          ok: true,
          integration: {
            userId: userData.user.id,
            providerToken: accessToken.token,
            githubLogin: installation.github_account_login ?? null,
          },
        };
      } catch {
        if (options?.requireInstallation && providerToken) {
          return {
            ok: true,
            integration: { userId: userData.user.id, providerToken, authMode: "session" },
          };
        }
        if (options?.requireInstallation) return { ok: false, reason: "installation_token_unavailable" };
      }
    }
  } catch {
    if (options?.requireInstallation && providerToken) {
      return {
        ok: true,
        integration: { userId: userData.user.id, providerToken, authMode: "session" },
      };
    }
    if (options?.requireInstallation) return { ok: false, reason: "installation_unavailable" };
  }

  if (options?.requireInstallation && providerToken) {
    return {
      ok: true,
      integration: { userId: userData.user.id, providerToken, authMode: "session" },
    };
  }

  if (options?.requireInstallation) return { ok: false, reason: "installation_missing" };

  if (providerToken) {
    return {
      ok: true,
      integration: {
        userId: userData.user.id,
        providerToken,
      },
    };
  }

  return { ok: false, reason: "no_token" };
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