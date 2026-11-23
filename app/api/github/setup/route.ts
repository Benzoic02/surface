import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";
import {
  createGitHubAppInstallationAccessToken,
  getGitHubAppInstallationDetails,
  getGitHubAppInstallationRepositories,
  getGitHubInstallationRecordById,
  syncInstallationRepositoryLinks,
  upsertGitHubInstallation,
  verifyGitHubRepositoryAccess,
} from "@/lib/github/installations";
import { syncRepositoryCatalog } from "@/lib/persistence/sync";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/url/origin";

function getCookieValue(request: Request, name: string) {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return cookie ? decodeURIComponent(cookie.slice(name.length + 1)) : null;
}

function validInstallState(request: Request, state: string | null) {
  const cookieState = getCookieValue(request, "surface_github_install_state");
  if (!state || !cookieState) return false;

  const expected = Buffer.from(cookieState);
  const actual = Buffer.from(state);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function onboardingRedirect(origin: string, status: string) {
  const response = NextResponse.redirect(new URL(`/onboarding?status=${encodeURIComponent(status)}`, origin), { status: 302 });
  response.cookies.set("surface_github_install_state", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(origin).protocol === "https:",
    path: "/api/github/setup",
    maxAge: 0,
  });
  return response;
}

function dashboardRedirect(origin: string) {
  const response = NextResponse.redirect(new URL("/dashboard", origin), { status: 302 });
  response.cookies.set("surface_github_install_state", "", {
    httpOnly: true,
    sameSite: "lax",
    secure: new URL(origin).protocol === "https:",
    path: "/api/github/setup",
    maxAge: 0,
  });
  return response;
}

async function verifyAndActivateUpdatedRepositories(input: {
  userId: string;
  installationId: number;
  repositories: Array<{
    id: number;
    name: string;
    full_name: string;
    owner: { login: string } | null;
  }>;
  repositoryLimit: number | null;
}): Promise<"ready" | "verification_failed" | "repository_limit_reached"> {
  const admin = createAdminClient();
  const { data: activeRepositories, error: activeRepositoriesError } = await admin
    .from("repositories")
    .select("github_repository_id")
    .eq("user_id", input.userId)
    .eq("is_active", true)
    .eq("github_access_status", "connected")
    .not("github_verified_at", "is", null);
  if (activeRepositoriesError) throw new Error("Active repository entitlement lookup failed");

  const activeRepositoryIds = new Set((activeRepositories ?? [])
    .map((repository) => Number(repository.github_repository_id)));
  if (input.repositoryLimit !== null && activeRepositoryIds.size > input.repositoryLimit) {
    return "repository_limit_reached";
  }

  let verificationFailed = false;
  let limitReached = false;
  for (const repository of input.repositories) {
    const repositoryId = Number(repository.id);
    if (!activeRepositoryIds.has(repositoryId) &&
      input.repositoryLimit !== null &&
      activeRepositoryIds.size >= input.repositoryLimit) {
      limitReached = true;
      continue;
    }

    try {
      const token = await createGitHubAppInstallationAccessToken(
        input.installationId,
        [repositoryId],
      );
      await verifyGitHubRepositoryAccess({
        installationToken: token.token,
        repositoryId,
        owner: repository.owner?.login ?? repository.full_name.split("/")[0] ?? "",
        name: repository.name,
      });
    } catch (error) {
      verificationFailed = true;
      console.warn("Updated GitHub repository access verification failed", {
        userId: input.userId,
        repositoryId,
        reason: error instanceof Error ? error.message : "unknown_error",
      });
      continue;
    }

    const { error: updateError } = await admin
      .from("repositories")
      .update({
        is_active: true,
        github_access_status: "connected",
        github_verified_at: new Date().toISOString(),
      })
      .eq("user_id", input.userId)
      .eq("github_repository_id", repositoryId);
    if (updateError) throw new Error("Updated repository activation persistence failed");
    activeRepositoryIds.add(repositoryId);
  }

  if (limitReached) return "repository_limit_reached";
  if (verificationFailed || activeRepositoryIds.size === 0) return "verification_failed";
  return "ready";
}

export async function GET(request: Request) {
  const { searchParams, origin: requestOrigin } = new URL(request.url);
  const origin = getAppOrigin(requestOrigin);
  const setupAction = searchParams.get("setup_action");
  const state = searchParams.get("state");
  const hasValidState = validInstallState(request, state);
  if ((setupAction !== "update" && !hasValidState) || (state && !hasValidState)) {
    return NextResponse.redirect(new URL("/onboarding?status=invalid_state", origin), { status: 302 });
  }

  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return onboardingRedirect(origin, "unauthenticated");
  }

  if (setupAction === "request") {
    return onboardingRedirect(origin, "pending_approval");
  }
  if (setupAction !== "install" && setupAction !== "update") {
    return onboardingRedirect(origin, "cancelled");
  }

  const installationIdRaw = searchParams.get("installation_id");
  const installationId = installationIdRaw ? Number(installationIdRaw) : Number.NaN;
  if (!Number.isSafeInteger(installationId) || installationId <= 0) {
    return onboardingRedirect(origin, "invalid_installation");
  }

  try {
    const details = await getGitHubAppInstallationDetails(installationId);
    if (details.id !== installationId) {
      return onboardingRedirect(origin, "invalid_installation");
    }

    const account = details.account;
    if (!account?.login || (account.type !== "User" && account.type !== "Organization")) {
      return onboardingRedirect(origin, "invalid_account");
    }

    const existing = await getGitHubInstallationRecordById(installationId);
    if (existing && existing.user_id !== userData.user.id) {
      return onboardingRedirect(origin, "installation_owned_by_another_user");
    }
    if (setupAction === "update" && !hasValidState && !existing) {
      return onboardingRedirect(origin, "installation_not_registered");
    }

    const metadata = (userData.user.user_metadata ?? {}) as Record<string, unknown>;
    const authenticatedLogin = [metadata.user_name, metadata.login, metadata.preferred_username]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0);
    if (account.type === "User") {
      if (!authenticatedLogin) return onboardingRedirect(origin, "account_identity_unavailable");
      if (account.login.toLowerCase() !== authenticatedLogin.toLowerCase()) {
        return onboardingRedirect(origin, "wrong_github_account");
      }
    }

    const isSuspended = Boolean(details.suspended_at || details.suspended_by);
    if (isSuspended) {
      await upsertGitHubInstallation({
        userId: userData.user.id,
        installationId,
        accountId: account.id ?? null,
        accountLogin: account.login,
        accountType: account.type,
        status: "suspended",
        repositorySelection: details.repository_selection === "all" ? "all" : "selected",
        permissions: details.permissions ?? {},
      });
      return onboardingRedirect(origin, "suspended");
    }

    const accessToken = await createGitHubAppInstallationAccessToken(installationId);
    const repositoriesResponse = await getGitHubAppInstallationRepositories(installationId, accessToken.token);
    const repositories = repositoriesResponse.repositories ?? [];
    const repositorySelection = details.repository_selection === "all" ? "all" : "selected";

    await upsertGitHubInstallation({
      userId: userData.user.id,
      installationId,
      accountId: account.id ?? null,
      accountLogin: account.login,
      accountType: account.type,
      status: "active",
      repositorySelection,
      permissions: details.permissions ?? {},
    });

    await syncRepositoryCatalog(userData.user.id, repositories.map((repository) => ({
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
    await syncInstallationRepositoryLinks(userData.user.id, installationId, repositories.map((repository) => ({
        id: repository.id,
        fullName: repository.full_name,
    })));

    const billing = await getBillingSnapshot(userData.user.id);
    const repositoryLimit = getPlanDefinition(billing.plan).repositoryLimit;
    if (repositoryLimit !== null && repositories.length > repositoryLimit) {
      return onboardingRedirect(origin, "scope_limit");
    }
    if (setupAction === "update" && repositories.length > 0 &&
      (details.permissions?.pull_requests === "read" || details.permissions?.pull_requests === "write")) {
      const result = await verifyAndActivateUpdatedRepositories({
        userId: userData.user.id,
        installationId,
        repositories,
        repositoryLimit,
      });
      if (result === "ready") return dashboardRedirect(origin);
      return onboardingRedirect(origin, result);
    }
    return onboardingRedirect(origin, repositories.length > 0 ? "verify" : "no_repositories");
  } catch (error) {
    console.error("GitHub App installation setup failed", {
      error: error instanceof Error ? error.message : "unknown_error",
      installationId,
    });
    return onboardingRedirect(origin, "install_failed");
  }
}
