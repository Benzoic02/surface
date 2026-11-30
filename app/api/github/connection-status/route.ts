import { NextResponse } from "next/server";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getGitHubAppWebhookConfiguration } from "@/lib/github/installations";

export async function GET() {
  const session = await createClient();
  const { data: userData, error: userError } = await session.auth.getUser();
  if (userError || !userData.user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const admin = createAdminClient();
  const userId = userData.user.id;
  const { data: installation } = await admin
    .from("github_installations")
    .select("github_installation_id, github_account_login, github_account_type, repository_selection, status")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const installationId = installation?.github_installation_id ?? null;
  const { data: syncedRows } = await admin
    .from("repositories")
    .select("github_repository_id")
    .eq("user_id", userId);
  const { data: accessibleRows } = installationId
    ? await admin.from("github_installation_repositories").select("github_repository_id").eq("github_installation_id", installationId)
    : { data: [] };
  const syncedIds = new Set((syncedRows ?? []).map((row) => String(row.github_repository_id)));
  const accessible = accessibleRows?.length ?? 0;
  const surfaceSynced = (accessibleRows ?? []).filter((row) => syncedIds.has(String(row.github_repository_id))).length;

  const { data: lastWebhook } = installationId
    ? await admin.from("github_webhook_deliveries").select("received_at, event_type, delivery_id, status, error_code, error_message, attempt_count, max_attempts, started_at, next_attempt_at, failed_at, processed_at").eq("installation_id", installationId).order("received_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const { data: lastJob } = await admin
    .from("analysis_jobs")
    .select("created_at, completed_at, head_sha, pull_request_id, repositories(full_name), pull_requests(number)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const jobRepository = Array.isArray(lastJob?.repositories) ? lastJob.repositories[0] : lastJob?.repositories;
  const jobPullRequest = Array.isArray(lastJob?.pull_requests) ? lastJob.pull_requests[0] : lastJob?.pull_requests;
  let configuredInApp: boolean | null = null;
  try {
    configuredInApp = (await getGitHubAppWebhookConfiguration()).configured;
  } catch {
    configuredInApp = null;
  }

  return NextResponse.json({
    connected: Boolean(installation && installation.status === "active"),
    installation: {
      exists: Boolean(installation),
      installationId: installationId === null ? null : String(installationId),
      accountLogin: installation?.github_account_login ?? null,
      accountType: installation?.github_account_type === "Organization" ? "Organization" : installation?.github_account_type === "User" ? "User" : null,
      repositorySelection: installation?.repository_selection === "all" ? "all" : installation?.repository_selection === "selected" ? "selected" : null,
      active: installation?.status === "active",
    },
    repositories: {
      count: accessible,
      accessible,
      surfaceSynced,
    },
    webhook: {
      configuredInApp,
      lastReceivedAt: lastWebhook?.received_at ?? null,
      lastEventType: lastWebhook?.event_type ?? null,
      lastDeliveryId: lastWebhook?.delivery_id ?? null,
      lastProcessingStatus: lastWebhook?.status ?? null,
      lastAttemptCount: lastWebhook?.attempt_count ?? 0,
      maxAttempts: lastWebhook?.max_attempts ?? null,
      lastStartedAt: lastWebhook?.started_at ?? null,
      nextAttemptAt: lastWebhook?.next_attempt_at ?? null,
      failedAt: lastWebhook?.failed_at ?? null,
      processedAt: lastWebhook?.processed_at ?? null,
      lastFailureCode: lastWebhook?.error_code ?? null,
      lastFailureReason: lastWebhook?.error_message ?? null,
    },
    analysis: {
      lastJobAt: lastJob?.created_at ?? null,
      lastCompletedAt: lastJob?.completed_at ?? null,
      lastRepository: jobRepository?.full_name ?? null,
      lastPrNumber: jobPullRequest?.number ?? null,
      lastHeadSha: lastJob?.head_sha ?? null,
    },
  });
}
