import { NextResponse } from "next/server";

import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";
import {
  createGitHubAppInstallationAccessToken,
  verifyGitHubRepositoryAccess,
} from "@/lib/github/installations";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  let originMatches = false;
  try {
    const requestOrigin = request.headers.get("origin");
    originMatches = Boolean(requestOrigin) && new URL(requestOrigin!).origin === new URL(request.url).origin;
  } catch {
    originMatches = false;
  }
  if (!originMatches) {
    return NextResponse.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const session = await createClient();
  const { data: userData, error: userError } = await session.auth.getUser();
  if (userError || !userData.user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const repositoryId = body && typeof body === "object"
    ? Number((body as Record<string, unknown>).repositoryId)
    : Number.NaN;
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) {
    return NextResponse.json({ error: "invalid_repository" }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const userId = userData.user.id;
    const { data: repository, error: repositoryError } = await admin
      .from("repositories")
      .select("id, github_repository_id, owner, name, full_name, is_active")
      .eq("user_id", userId)
      .eq("github_repository_id", repositoryId)
      .maybeSingle();

    if (repositoryError) throw new Error("Repository lookup failed");
    if (!repository) return NextResponse.json({ error: "repository_not_found" }, { status: 404 });

    const { data: links, error: linksError } = await admin
      .from("github_installation_repositories")
      .select("github_installation_id")
      .eq("user_id", userId)
      .eq("github_repository_id", repositoryId);
    if (linksError) throw new Error("Installation repository lookup failed");
    if (!links?.length) return NextResponse.json({ error: "repository_not_installed" }, { status: 403 });

    const installationIds = Array.from(new Set(links.map((link) => Number(link.github_installation_id))));
    const { data: installations, error: installationError } = await admin
      .from("github_installations")
      .select("github_installation_id, permissions")
      .eq("user_id", userId)
      .eq("status", "active")
      .in("github_installation_id", installationIds);
    if (installationError) throw new Error("Installation lookup failed");
    const installation = installations?.[0];
    if (!installation) return NextResponse.json({ error: "installation_unavailable" }, { status: 409 });

    const billing = await getBillingSnapshot(userId);
    const limit = getPlanDefinition(billing.plan).repositoryLimit;
    const { data: installationRepositories, error: scopeError } = await admin
      .from("github_installation_repositories")
      .select("github_repository_id")
      .eq("user_id", userId)
      .eq("github_installation_id", installation.github_installation_id);
    if (scopeError) throw new Error("Installation repository access lookup failed");
    if (limit !== null && (installationRepositories?.length ?? 0) > limit) {
      return NextResponse.json({ error: "installation_scope_exceeds_plan", limit }, { status: 409 });
    }

    const permissions = (installation.permissions ?? {}) as Record<string, string>;
    if (permissions.pull_requests !== "read" && permissions.pull_requests !== "write") {
      return NextResponse.json({
        error: "permission_required",
        permission: "Pull requests: Read",
      }, { status: 409 });
    }

    const { data: activeRepositories, error: activeRepositoriesError } = await admin
      .from("repositories")
      .select("github_repository_id")
      .eq("user_id", userId)
      .eq("is_active", true);
    if (activeRepositoriesError) throw new Error("Repository entitlement lookup failed");
    const alreadyActive = repository.is_active ||
      (activeRepositories ?? []).some((active) => Number(active.github_repository_id) === repositoryId);
    const activeCount = new Set((activeRepositories ?? []).map((active) => Number(active.github_repository_id))).size;
    if (!alreadyActive && limit !== null && activeCount >= limit) {
      return NextResponse.json({ error: "repository_limit_reached", limit, activeCount }, { status: 409 });
    }

    const installationId = Number(installation.github_installation_id);
    const token = await createGitHubAppInstallationAccessToken(installationId, [repositoryId]);
    try {
      await verifyGitHubRepositoryAccess({
        installationToken: token.token,
        repositoryId,
        owner: repository.owner,
        name: repository.name,
      });
    } catch (error) {
      await admin
        .from("repositories")
        .update({ is_active: false, github_access_status: "requires_attention" })
        .eq("id", repository.id)
        .eq("user_id", userId);

      const message = error instanceof Error ? error.message : "Repository access verification failed";
      console.warn("GitHub repository access verification failed", {
        userId,
        repositoryId,
        reason: message,
      });
      return NextResponse.json({ error: "repository_access_unavailable" }, { status: 422 });
    }

    const { error: updateError } = await admin
      .from("repositories")
      .update({
        is_active: true,
        github_access_status: "connected",
        github_verified_at: new Date().toISOString(),
      })
      .eq("id", repository.id)
      .eq("user_id", userId);
    if (updateError) throw new Error("Repository activation persistence failed");

    return NextResponse.json({ ok: true, repository: repository.full_name });
  } catch (error) {
    console.error("Repository activation failed", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return NextResponse.json({ error: "repository_activation_failed" }, { status: 500 });
  }
}
