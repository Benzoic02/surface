import "server-only";

import { createClient } from "@/lib/supabase/server";

export type AuthenticatedGitHubIntegration = {
  userId: string;
  providerToken: string;
};

export type AuthenticatedGitHubIntegrationResult =
  | { ok: true; integration: AuthenticatedGitHubIntegration }
  | { ok: false; reason: "unauthenticated" | "no_token" };

export class GitHubApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly isRateLimited: boolean,
  ) {
    super(`GitHub request failed with ${status}`);
  }
}

export async function getAuthenticatedGitHubIntegration(): Promise<AuthenticatedGitHubIntegrationResult> {
  const supabase = await createClient();
  const { data: userData, error } = await supabase.auth.getUser();

  if (error || !userData.user) {
    return { ok: false, reason: "unauthenticated" };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const providerToken = sessionData.session?.provider_token ?? null;

  if (!providerToken) {
    return { ok: false, reason: "no_token" };
  }

  return {
    ok: true,
    integration: {
      userId: userData.user.id,
      providerToken,
    },
  };
}

export async function githubJson<T>(
  integration: AuthenticatedGitHubIntegration,
  url: string,
): Promise<T> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${integration.providerToken}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "surface-app",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new GitHubApiError(
      response.status,
      response.status === 429 || response.headers.get("x-ratelimit-remaining") === "0",
    );
  }

  return (await response.json()) as T;
}

export async function getCurrentGitHubUser(integration: AuthenticatedGitHubIntegration) {
  return githubJson<{ login: string }>(integration, "https://api.github.com/user");
}