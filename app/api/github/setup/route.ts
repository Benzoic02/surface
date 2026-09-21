import { createPrivateKey, createSign } from "node:crypto";

import { NextResponse } from "next/server";

import { syncInstallationRepositoryLinks, upsertGitHubInstallation } from "@/lib/github/installations";
import { syncRepositoryCatalog } from "@/lib/persistence/sync";
import { createClient } from "@/lib/supabase/server";

function createGitHubAppJwt(): string {
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;

  if (!appId || !privateKey) {
    throw new Error("GitHub App app ID and private key are not configured");
  }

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

async function githubJson<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "surface-app",
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new Error(`GitHub App request failed (${response.status}): ${message || response.statusText}`);
  }

  return (await response.json()) as T;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const installationIdRaw = searchParams.get("installation_id");
  const installationId = installationIdRaw ? Number.parseInt(installationIdRaw, 10) : Number.NaN;

  if (!Number.isInteger(installationId) || installationId <= 0) {
    return NextResponse.redirect(new URL("/login?error=invalid_installation", origin), { status: 302 });
  }

  try {
    const supabase = await createClient();
    const { data: userData, error: userError } = await supabase.auth.getUser();

    if (userError || !userData.user) {
      return NextResponse.redirect(new URL("/login?error=unauthenticated", origin), { status: 302 });
    }

    const jwt = createGitHubAppJwt();
    const installationDetails = await githubJson<{ id?: number; account?: { id?: number | string; login?: string; type?: string } | null; login?: string; type?: string; permissions?: Record<string, string>; repository_selection?: string }>(`https://api.github.com/app/installations/${installationId}`, jwt);
    const installationAccount = installationDetails.account ?? (typeof installationDetails.login === "string" ? {
      id: installationDetails.id ?? null,
      login: installationDetails.login,
      type: installationDetails.type ?? null,
    } : null);
    const accessTokenResponse = await githubJson<{ token?: string }>(`https://api.github.com/app/installations/${installationId}/access_tokens`, jwt, { method: "POST" });
    if (typeof accessTokenResponse.token !== "string" || accessTokenResponse.token.length === 0) {
      throw new Error("GitHub installation access token was not returned");
    }
    const installationToken = accessTokenResponse.token;
    const repositoriesResponse = await githubJson<{ repositories?: Array<{ id: number; name: string; full_name: string; description: string | null; private: boolean; default_branch: string | null; html_url: string; updated_at: string; open_issues_count: number; language: string | null; owner?: { login?: string } | null }> }>(`https://api.github.com/installation/repositories?per_page=100`, installationToken);

    const repositorySelection = installationDetails.repository_selection === "all" || installationDetails.repository_selection === "selected"
      ? installationDetails.repository_selection
      : "selected";

    const persistedInstallation = await upsertGitHubInstallation({
      userId: userData.user.id,
      installationId,
      accountId: installationAccount?.id ?? null,
      accountLogin: installationAccount?.login ?? null,
      accountType: installationAccount?.type ?? null,
      status: "active",
      repositorySelection,
      permissions: installationDetails.permissions ?? {},
    });

    const repositories = (repositoriesResponse.repositories ?? []).map((repository) => ({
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

    await syncRepositoryCatalog(userData.user.id, repositories, []);
    await syncInstallationRepositoryLinks(userData.user.id, installationId, repositories.map((repository) => ({
      id: Number(repository.id),
      fullName: repository.fullName,
    })));

    const redirectUrl = new URL("/dashboard", origin);
    redirectUrl.searchParams.set("installed", "true");
    redirectUrl.searchParams.set("repositories", String(repositories.length));
    redirectUrl.searchParams.set("installation_id", String(persistedInstallation.github_installation_id ?? installationId));
    return NextResponse.redirect(redirectUrl, { status: 302 });
  } catch (error) {
    console.error("GitHub App installation setup failed", {
      error: error instanceof Error ? error.message : "unknown_error",
      installationId,
    });
    return NextResponse.redirect(new URL("/login?error=install_failed", origin), { status: 302 });
  }
}
