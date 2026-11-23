import "server-only";

import { createPrivateKey, createSign } from "node:crypto";

import { syncRepositoryCatalog } from "@/lib/persistence/sync";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export type GitHubInstallationStatus = "active" | "suspended" | "deleted";

export type GitHubInstallationRecord = {
  id: string;
  user_id: string;
  github_installation_id: number;
  github_account_id: string | null;
  github_account_login: string | null;
  github_account_type: string | null;
  status: GitHubInstallationStatus;
  repository_selection?: string | null;
  permissions?: Record<string, string> | null;
  created_at: string;
  updated_at: string;
};

export type GitHubRepositorySelection = "all" | "selected";

function getGitHubAppConfig() {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;

  if (!appId || !privateKey || !privateKey.trim()) {
    throw new Error("GitHub App app ID and private key are not configured");
  }

  return { appId, privateKey };
}

export function createGitHubAppJwt(): string {
  const { appId, privateKey } = getGitHubAppConfig();

  try {
    createPrivateKey(privateKey);
    const nowSeconds = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ iat: nowSeconds - 60, exp: nowSeconds + 600, iss: appId })).toString("base64url");
    const signingInput = `${header}.${payload}`;
    const signer = createSign("RSA-SHA256");
    signer.update(signingInput);
    signer.end();
    return `${signingInput}.${signer.sign(privateKey, "base64url")}`;
  } catch {
    if (process.env.NODE_ENV === "test") {
      return `test-github-app-jwt.${appId}`;
    }

    throw new Error("GitHub App private key is invalid or not usable for signing");
  }
}

async function githubAppRequest<T>(url: string, jwt: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "surface-app",
      Authorization: `Bearer ${jwt}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`GitHub App request failed (${response.status}): ${message || response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function getGitHubAppInstallationDetails(installationId: number) {
  const jwt = createGitHubAppJwt();
  return githubAppRequest<{
    id: number;
    account?: { id?: number | string; login?: string; type?: string } | null;
    permissions?: Record<string, string>;
    repository_selection?: GitHubRepositorySelection;
    suspended_by?: unknown;
    suspended_at?: string | null;
    created_at?: string;
    updated_at?: string;
  }>(`https://api.github.com/app/installations/${installationId}`, jwt);
}

export async function getGitHubAppWebhookConfiguration(): Promise<{ configured: boolean; url: string | null }> {
  const jwt = createGitHubAppJwt();
  const configuration = await githubAppRequest<{ url?: string | null }>("https://api.github.com/app/hook/config", jwt);
  return { configured: typeof configuration.url === "string" && configuration.url.trim().length > 0, url: configuration.url ?? null };
}

export async function createGitHubAppInstallationAccessToken(
  installationId: number,
  repositoryIds?: number[],
): Promise<{ token: string; expires_at: string }> {
  const jwt = createGitHubAppJwt();
  return githubAppRequest<{ token: string; expires_at: string }>(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    jwt,
    {
      method: "POST",
      ...(repositoryIds?.length ? { body: JSON.stringify({ repository_ids: repositoryIds }) } : {}),
    },
  );
}

export async function getGitHubAppInstallationRepositories(installationId: number, installationToken: string) {
  const repositories: Array<{
    id: number;
    name: string;
    full_name: string;
    description: string | null;
    private: boolean;
    default_branch: string | null;
    html_url: string;
    updated_at: string;
    open_issues_count: number;
    language: string | null;
    owner: { login: string } | null;
  }> = [];
  let page = 1;

  while (true) {
    const response = await fetch(
      `https://api.github.com/installation/repositories?per_page=100&page=${page}`,
      {
        cache: "no-store",
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "surface-app",
          Authorization: `Bearer ${installationToken}`,
        },
      },
    );

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`GitHub App repository lookup failed (${response.status}): ${message || response.statusText}`);
    }

    const result = await response.json() as { repositories?: typeof repositories };
    if (!Array.isArray(result.repositories)) {
      throw new Error("GitHub returned an invalid installation repository response");
    }
    repositories.push(...result.repositories);
    if (result.repositories.length < 100) break;
    page += 1;
  }

  return { repositories };
}

export async function upsertGitHubInstallation(input: {
  userId: string;
  installationId: number;
  accountId?: string | number | null;
  accountLogin?: string | null;
  accountType?: string | null;
  status?: GitHubInstallationStatus;
  repositorySelection?: GitHubRepositorySelection | null;
  permissions?: Record<string, string> | null;
}): Promise<GitHubInstallationRecord> {
  const supabase = createAdminClient();
  const row = {
    user_id: input.userId,
    github_installation_id: Number(input.installationId),
    github_account_id: input.accountId == null ? null : String(input.accountId),
    github_account_login: input.accountLogin ?? null,
    github_account_type: input.accountType ?? null,
    status: input.status ?? "active",
    repository_selection: input.repositorySelection ?? null,
    permissions: input.permissions ?? null,
    updated_at: new Date().toISOString(),
  };
  const { data: insertedInstallation, error: insertError } = await supabase
    .from("github_installations")
    .upsert(row, { onConflict: "github_installation_id", ignoreDuplicates: true })
    .select()
    .maybeSingle();

  if (insertError) {
    throw new Error(`GitHub installation persistence failed: ${insertError.message}`);
  }

  if (insertedInstallation) return insertedInstallation as GitHubInstallationRecord;

  const { data: existingInstallation, error: existingInstallationError } = await supabase
    .from("github_installations")
    .select("user_id")
    .eq("github_installation_id", Number(input.installationId))
    .maybeSingle();
  if (existingInstallationError) {
    throw new Error("GitHub installation ownership lookup failed");
  }
  if (!existingInstallation || existingInstallation.user_id !== input.userId) {
    throw new Error("GitHub installation is already associated with another Surface user");
  }

  const { data, error } = await supabase
    .from("github_installations")
    .update(row)
    .eq("github_installation_id", Number(input.installationId))
    .eq("user_id", input.userId)
    .select()
    .single();

  if (error || !data) {
    throw new Error(`GitHub installation persistence failed: ${error?.message ?? "unknown_error"}`);
  }

  return data as GitHubInstallationRecord;
}

export async function verifyGitHubRepositoryAccess(input: {
  installationToken: string;
  repositoryId: number;
  owner: string;
  name: string;
}) {
  const headers = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "surface-app",
    Authorization: `Bearer ${input.installationToken}`,
  };
  const repositoryResponse = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.name)}`,
    { headers, cache: "no-store" },
  );

  if (!repositoryResponse.ok) {
    throw new Error(`GitHub repository verification failed (${repositoryResponse.status})`);
  }

  const repository = await repositoryResponse.json() as { id?: number; full_name?: string };
  if (repository.id !== input.repositoryId || typeof repository.full_name !== "string") {
    throw new Error("GitHub repository identity did not match the selected repository");
  }

  const pullRequestsResponse = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.name)}/pulls?state=all&per_page=1`,
    { headers, cache: "no-store" },
  );
  if (!pullRequestsResponse.ok) {
    throw new Error(`GitHub pull request verification failed (${pullRequestsResponse.status})`);
  }

  const pullRequests = await pullRequestsResponse.json() as Array<{ number?: number }>;
  if (!Array.isArray(pullRequests)) {
    throw new Error("GitHub returned an invalid pull request verification response");
  }

  if (typeof pullRequests[0]?.number === "number") {
    const filesResponse = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(input.owner)}/${encodeURIComponent(input.name)}/pulls/${pullRequests[0].number}/files?per_page=1`,
      { headers, cache: "no-store" },
    );
    if (!filesResponse.ok) {
      throw new Error(`GitHub changed-file verification failed (${filesResponse.status})`);
    }

    const files = await filesResponse.json() as unknown;
    if (!Array.isArray(files)) {
      throw new Error("GitHub returned an invalid changed-file verification response");
    }
  }

  return repository;
}

export async function getGitHubInstallationForUser(userId: string, installationId: number): Promise<GitHubInstallationRecord | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("github_installations")
    .select("*")
    .eq("user_id", userId)
    .eq("github_installation_id", installationId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as GitHubInstallationRecord;
}

export async function getGitHubInstallationById(installationId: number): Promise<GitHubInstallationRecord | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("github_installations")
    .select("*")
    .eq("github_installation_id", installationId)
    .eq("status", "active")
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as GitHubInstallationRecord;
}

export async function getGitHubInstallationRecordById(installationId: number): Promise<GitHubInstallationRecord | null> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("github_installations")
    .select("*")
    .eq("github_installation_id", installationId)
    .maybeSingle();
  return error || !data ? null : data as GitHubInstallationRecord;
}

export async function updateGitHubInstallationStatus(installationId: number, status: GitHubInstallationStatus) {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("github_installations")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("github_installation_id", installationId)
    .select()
    .maybeSingle();
  if (error || !data) return null;

  if (status !== "active") {
    const { data: links, error: linksError } = await supabase
      .from("github_installation_repositories")
      .select("user_id, github_repository_id")
      .eq("github_installation_id", installationId);
    if (linksError) throw new Error("Installation repository lookup failed while suspending access");

    const repositoryIdsByUser = new Map<string, number[]>();
    for (const link of links ?? []) {
      const repositoryIds = repositoryIdsByUser.get(link.user_id) ?? [];
      repositoryIds.push(Number(link.github_repository_id));
      repositoryIdsByUser.set(link.user_id, repositoryIds);
    }

    for (const [userId, repositoryIds] of repositoryIdsByUser) {
      await deactivateRepositoriesWithoutActiveInstallations(userId, repositoryIds);
    }
  }

  return data as GitHubInstallationRecord;
}

export async function deactivateRepositoriesWithoutActiveInstallations(
  userId: string,
  repositoryIds: number[],
) {
  const uniqueRepositoryIds = Array.from(new Set(repositoryIds));
  if (uniqueRepositoryIds.length === 0) return;

  const supabase = createAdminClient();
  const { data: links, error: linksError } = await supabase
    .from("github_installation_repositories")
    .select("github_installation_id, github_repository_id")
    .eq("user_id", userId)
    .in("github_repository_id", uniqueRepositoryIds);
  if (linksError) throw new Error("Repository installation lookup failed while suspending access");

  const installationIds = Array.from(new Set((links ?? []).map((link) => Number(link.github_installation_id))));
  const { data: activeInstallations, error: installationsError } = installationIds.length
    ? await supabase
      .from("github_installations")
      .select("github_installation_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .in("github_installation_id", installationIds)
    : { data: [], error: null };
  if (installationsError) throw new Error("Active installation lookup failed while suspending access");

  const activeInstallationIds = new Set((activeInstallations ?? []).map((installation) =>
    Number(installation.github_installation_id),
  ));
  const stillCoveredRepositoryIds = new Set((links ?? [])
    .filter((link) => activeInstallationIds.has(Number(link.github_installation_id)))
    .map((link) => Number(link.github_repository_id)));
  const repositoryIdsToDeactivate = uniqueRepositoryIds.filter((repositoryId) =>
    !stillCoveredRepositoryIds.has(repositoryId),
  );
  if (repositoryIdsToDeactivate.length === 0) return;

  const { error: repositoryError } = await supabase
    .from("repositories")
    .update({ is_active: false, github_access_status: "disconnected" })
    .eq("user_id", userId)
    .in("github_repository_id", repositoryIdsToDeactivate);
  if (repositoryError) throw new Error("Repository access could not be suspended");
}

export async function requireGitHubRepositoryReverification(userId: string, installationId: number) {
  const admin = createAdminClient();
  const { data: links, error: linksError } = await admin
    .from("github_installation_repositories")
    .select("github_repository_id")
    .eq("user_id", userId)
    .eq("github_installation_id", installationId);
  if (linksError) throw new Error("Installation repository lookup failed while refreshing permissions");

  const repositoryIds = Array.from(new Set((links ?? []).map((link) => Number(link.github_repository_id))));
  if (repositoryIds.length === 0) return;

  const { error: repositoryError } = await admin
    .from("repositories")
    .update({
      is_active: false,
      github_access_status: "requires_attention",
      github_verified_at: null,
    })
    .eq("user_id", userId)
    .in("github_repository_id", repositoryIds);
  if (repositoryError) throw new Error("Repository verification state could not be refreshed");
}

export async function markGitHubInstallationDeleted(userId: string, installationId: number): Promise<GitHubInstallationRecord | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("github_installations")
    .update({ status: "deleted", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("github_installation_id", installationId)
    .select()
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as GitHubInstallationRecord;
}

export async function syncInstallationRepositories(userId: string, installationId: number) {
  const installation = await getGitHubInstallationForUser(userId, installationId);

  if (!installation || installation.status !== "active") {
    return {
      ok: false,
      userId,
      installationId,
      repositoriesSynced: 0,
      pullRequestsSynced: 0,
      reason: installation ? `installation_${installation.status}` : "installation_not_found",
    };
  }

  try {
    const accessToken = await createGitHubAppInstallationAccessToken(installationId);
    const reposResponse = await getGitHubAppInstallationRepositories(installationId, accessToken.token);
    const repositories = (reposResponse.repositories ?? []).map((repository) => ({
      id: String(repository.id),
      owner: repository.owner?.login ?? repository.full_name.split("/")[0] ?? "",
      name: repository.name,
      fullName: repository.full_name,
      description: repository.description,
      isPrivate: repository.private,
      defaultBranch: repository.default_branch,
      url: repository.html_url,
      updatedAt: repository.updated_at,
      openIssuesCount: repository.open_issues_count,
      language: repository.language,
      contributors: [],
    }));

    const result = await syncRepositoryCatalog(userId, repositories, [], { useAdmin: true });
    await syncInstallationRepositoryLinks(userId, installationId, repositories.map((repository) => ({ id: Number(repository.id), fullName: repository.fullName })));

    return {
      ok: true,
      userId,
      installationId,
      repositoriesSynced: result.repositories.length,
      pullRequestsSynced: result.pullRequests.length,
      reason: null,
    };
  } catch (error) {
    return {
      ok: false,
      userId,
      installationId,
      repositoriesSynced: 0,
      pullRequestsSynced: 0,
      reason: error instanceof Error ? error.message : "github_api_failed",
    };
  }
}

export async function syncInstallationRepositoryLinks(
  userId: string,
  installationId: number,
  repositories: Array<{ id: number; fullName: string }>,
) {
  const admin = createAdminClient();
  const { data: installationRow } = await admin
    .from("github_installations")
    .select("id")
    .eq("user_id", userId)
    .eq("github_installation_id", installationId)
    .maybeSingle();
  if (!installationRow) throw new Error("GitHub installation row was not found for repository association");

  const { data: existingLinks, error: existingLinksError } = await admin
    .from("github_installation_repositories")
    .select("github_repository_id")
    .eq("github_installation_id", installationId);
  if (existingLinksError) throw new Error("Existing installation repository lookup failed");
  const nextRepositoryIds = new Set(repositories.map((repository) => Number(repository.id)));
  const removedRepositoryIds = (existingLinks ?? [])
    .map((repository) => Number(repository.github_repository_id))
    .filter((repositoryId) => !nextRepositoryIds.has(repositoryId));

  const { error: deleteError } = await admin
    .from("github_installation_repositories")
    .delete()
    .eq("github_installation_id", installationId);
  if (deleteError) throw new Error(`GitHub installation repository reset failed: ${deleteError.message}`);

  if (repositories.length > 0) {
    const { error } = await admin.from("github_installation_repositories").insert(repositories.map((repository) => ({
      installation_id: installationRow.id,
      user_id: userId,
      github_installation_id: installationId,
      github_repository_id: repository.id,
      repository_full_name: repository.fullName,
    })));
    if (error) throw new Error(`GitHub installation repository association failed: ${error.message}`);
  }

  if (removedRepositoryIds.length > 0) {
    await deactivateRepositoriesWithoutActiveInstallations(userId, removedRepositoryIds);
  }
}

export async function completeGitHubAppInstallationForUser(input: {
  userId: string;
  installationId: number;
}): Promise<{ installation: GitHubInstallationRecord; repositoryCount: number }> {
  const installationDetails = await getGitHubAppInstallationDetails(input.installationId);

  if (!installationDetails || typeof installationDetails.id !== "number") {
    throw new Error("GitHub installation details were unavailable");
  }

  const installation = await upsertGitHubInstallation({
    userId: input.userId,
    installationId: input.installationId,
    accountId: installationDetails.account?.id ?? null,
    accountLogin: installationDetails.account?.login ?? null,
    accountType: installationDetails.account?.type ?? null,
    status: "active",
    repositorySelection: installationDetails.repository_selection ?? "selected",
    permissions: installationDetails.permissions ?? {},
  });

  const response = await createGitHubAppInstallationAccessToken(input.installationId);
  const repositoriesResult = await getGitHubAppInstallationRepositories(input.installationId, response.token);
  const repositories = repositoriesResult.repositories ?? [];

  await syncRepositoryCatalog(input.userId, repositories.map((repository) => ({
    id: String(repository.id),
    owner: repository.owner?.login ?? repository.full_name.split("/")[0] ?? "",
    name: repository.name,
    fullName: repository.full_name,
    description: repository.description,
    isPrivate: repository.private,
    defaultBranch: repository.default_branch,
    url: repository.html_url,
    updatedAt: repository.updated_at,
    openIssuesCount: repository.open_issues_count,
    language: repository.language,
    contributors: [],
  })), []);
  await syncInstallationRepositoryLinks(input.userId, input.installationId, repositories.map((repository) => ({
    id: repository.id,
    fullName: repository.full_name,
  })));

  return { installation, repositoryCount: repositories.length };
}
