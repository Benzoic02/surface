import { NextResponse } from "next/server";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import { runProductionConnectivityDiagnostics } from "@/lib/diagnostics/production";
import { getConnectionDiagnosticStates } from "@/lib/github/connection-diagnostics";

function hasDiagnosticAccess(user: { id: string; app_metadata?: Record<string, unknown> | null }) {
  if (process.env.NODE_ENV !== "production") return true;
  const configured = (process.env.ADMIN_USER_IDS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  return configured.includes(user.id) || user.app_metadata?.role === "admin";
}

export async function GET(request: Request) {
  const session = await createClient();
  const { data: userData } = await session.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  if (!hasDiagnosticAccess(userData.user)) return NextResponse.json({ error: "diagnostics_not_available" }, { status: 403 });

  const requestOrigin = new URL(request.url).origin;
  const production = await runProductionConnectivityDiagnostics({ userId: userData.user.id, origin: requestOrigin });

  const admin = createAdminClient();
  const userId = userData.user.id;
  const { data: installation } = await admin.from("github_installations").select("id, github_installation_id, status, github_account_login, github_account_type, repository_selection").eq("user_id", userId).order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const { data: accessibleRows } = installation ? await admin.from("github_installation_repositories").select("github_repository_id, repository_full_name").eq("github_installation_id", installation.github_installation_id) : { data: [] };
  const { data: syncedRows } = await admin.from("repositories").select("github_repository_id, full_name").eq("user_id", userId);
  const syncedIds = new Set((syncedRows ?? []).map((row) => String(row.github_repository_id)));
  const { data: lastWebhook } = installation ? await admin.from("github_webhook_deliveries").select("delivery_id, event_type, status, error_code, error_message, received_at, processed_at, started_at, next_attempt_at, failed_at, attempt_count, max_attempts, analysis_job_id").eq("installation_id", installation.github_installation_id).order("received_at", { ascending: false }).limit(1).maybeSingle() : { data: null };
  const { data: lastJob } = await admin.from("analysis_jobs").select("id, status, head_sha, attempt_count, created_at, completed_at, analysis_run_id, pull_requests(number, repository_id), repositories(full_name)").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const { data: lastCompleted } = await admin.from("analysis_runs").select("id, status, head_sha, completed_at, pull_requests(number, repository_id), repositories(full_name)").eq("user_id", userId).eq("status", "completed").order("completed_at", { ascending: false }).limit(1).maybeSingle();

  const states = getConnectionDiagnosticStates({
    userFound: true,
    installationFound: Boolean(installation),
    installationBelongsToUser: Boolean(installation),
    installationActive: installation?.status === "active",
    accessibleRepositoryCount: accessibleRows?.length ?? 0,
    syncedRepositoryCount: syncedRows?.length ?? 0,
    unsyncedAccessibleRepositoryCount: (accessibleRows ?? []).filter((row) => !syncedIds.has(String(row.github_repository_id))).length,
    webhookReceived: Boolean(lastWebhook),
    webhookFailed: lastWebhook?.status === "failed",
    webhookProcessedWithoutJob: lastWebhook?.status === "processed" && !lastWebhook.analysis_job_id && lastWebhook.event_type === "pull_request",
    jobStatus: lastJob?.status ?? null,
    workerAttempts: Number(lastJob?.attempt_count ?? 0),
    analysisFailed: lastJob?.status === "failed",
    analysisStale: Boolean(lastCompleted && lastJob?.head_sha && lastCompleted.head_sha !== lastJob.head_sha),
    currentResultFound: Boolean(lastCompleted),
    dashboardAssessmentFound: Boolean(lastCompleted),
  });

  return NextResponse.json({
    production,
    authenticated_user: { id: userId, email: userData.user.email ?? null },
    state_codes: states,
    github_installation: installation ? { exists: true, installation_id: String(installation.github_installation_id), status: installation.status, github_account: installation.github_account_login, account_type: installation.github_account_type, repository_selection: installation.repository_selection } : { exists: false },
    installation_id: installation ? String(installation.github_installation_id) : null,
    installation_status: installation?.status ?? null,
    github_account: installation?.github_account_login ?? null,
    repository_selection: installation?.repository_selection ?? null,
    accessible_repository_count: accessibleRows?.length ?? 0,
    synced_repository_count: syncedRows?.length ?? 0,
    webhook_last_received: lastWebhook?.received_at ?? null,
    webhook_last_processed: lastWebhook?.processed_at ?? null,
    webhook_last_started: lastWebhook?.started_at ?? null,
    webhook_next_attempt_at: lastWebhook?.next_attempt_at ?? null,
    webhook_failed_at: lastWebhook?.failed_at ?? null,
    webhook_attempt_count: lastWebhook?.attempt_count ?? 0,
    webhook_max_attempts: lastWebhook?.max_attempts ?? null,
    last_webhook_delivery_id: lastWebhook?.delivery_id ?? null,
    last_webhook_event: lastWebhook?.event_type ?? null,
    last_webhook_error_code: lastWebhook?.error_code ?? null,
    last_webhook_error: lastWebhook?.error_message ?? null,
    last_job: lastJob ? { id: lastJob.id, status: lastJob.status, head_sha: lastJob.head_sha, attempt_count: lastJob.attempt_count, created_at: lastJob.created_at, completed_at: lastJob.completed_at, analysis_run_id: lastJob.analysis_run_id } : null,
    last_completed_analysis: lastCompleted ? { id: lastCompleted.id, status: lastCompleted.status, head_sha: lastCompleted.head_sha, completed_at: lastCompleted.completed_at } : null,
  });
}
