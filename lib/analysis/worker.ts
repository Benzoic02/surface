import "server-only";

import { createAdminClient } from "@/lib/supabase/server";
import { createGitHubAppInstallationAccessToken } from "@/lib/github/installations";
import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";
import { getPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import {
  getAnalysisJob,
  getAnalysisJobByIdempotencyKey,
  transitionAnalysisJob,
  updateAnalysisJob,
} from "@/lib/analysis/analysis-jobs-repository";
import {
  createAnalysisJob,
  type AnalysisJob,
} from "@/lib/analysis/jobs";

export type AnalysisExecutionResult = {
  ok: boolean;
  job: AnalysisJob | null;
  reason?: string;
};

export async function claimNextQueuedAnalysisJob(workerId: string): Promise<AnalysisJob | null> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("status", "queued")
    .order("requested_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const job = {
    id: data.id,
    user_id: data.user_id,
    repository_id: data.repository_id,
    pull_request_id: data.pull_request_id,
    trigger_type: data.trigger_type,
    status: data.status,
    requested_at: data.requested_at,
    started_at: data.started_at,
    completed_at: data.completed_at,
    failed_at: data.failed_at,
    stale_at: data.stale_at,
    error_code: data.last_error_code,
    error_message_safe: data.last_error_safe,
    analysis_run_id: data.analysis_run_id,
    idempotency_key: data.idempotency_key,
    head_sha: data.head_sha,
    base_sha: data.base_sha,
    attempt_count: Number(data.attempt_count ?? 0),
    max_attempts: Number(data.max_attempts ?? 3),
    priority: data.priority ?? "normal",
    analysis_version: data.analysis_version ?? "v1",
    created_at: data.created_at,
    updated_at: data.updated_at,
  } as AnalysisJob;

  const claimed = await transitionAnalysisJob({
    job,
    to: "running",
    userId: job.user_id,
    timestamp: new Date().toISOString(),
    useAdminDatabase: true,
  });

  return {
    ...claimed,
    workerId,
  } as AnalysisJob & { workerId?: string };
}

export async function recoverExpiredRunningJobs(workerId: string, options?: { leaseTimeoutMs?: number }): Promise<AnalysisJob[]> {
  const supabase = createAdminClient();
  const leaseTimeoutMs = options?.leaseTimeoutMs ?? 15 * 60 * 1000;
  const cutoff = new Date(Date.now() - leaseTimeoutMs).toISOString();

  const { data, error } = await supabase
    .from("analysis_jobs")
    .update({
      status: "queued",
      started_at: null,
      updated_at: new Date().toISOString(),
    })
    .in("status", ["running"])
    .lt("started_at", cutoff)
    .select("*");

  if (error || !data) {
    return [];
  }

  return data.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    repository_id: row.repository_id,
    pull_request_id: row.pull_request_id,
    trigger_type: row.trigger_type,
    status: row.status,
    requested_at: row.requested_at,
    started_at: row.started_at,
    completed_at: row.completed_at,
    failed_at: row.failed_at,
    stale_at: row.stale_at,
    error_code: row.last_error_code,
    error_message_safe: row.last_error_safe,
    analysis_run_id: row.analysis_run_id,
    idempotency_key: row.idempotency_key,
    head_sha: row.head_sha,
    base_sha: row.base_sha,
    attempt_count: Number(row.attempt_count ?? 0),
    max_attempts: Number(row.max_attempts ?? 3),
    priority: row.priority ?? "normal",
    analysis_version: row.analysis_version ?? "v1",
    created_at: row.created_at,
    updated_at: row.updated_at,
  } as AnalysisJob));
}

export async function markAnalysisJobCompleted(
  job: AnalysisJob,
  result: { analysisRunId?: string | null },
  options?: { completedAt?: string },
): Promise<AnalysisJob> {
  return updateAnalysisJob({
    userId: job.user_id,
    id: job.id,
    updates: {
      status: "completed",
      completed_at: options?.completedAt ?? new Date().toISOString(),
      analysis_run_id: result.analysisRunId ?? job.analysis_run_id ?? null,
      error_code: null,
      error_message_safe: null,
    },
    useAdminDatabase: true,
  });
}

export async function markAnalysisJobFailed(
  job: AnalysisJob,
  error: { code: string; message: string },
  options?: { failedAt?: string },
): Promise<AnalysisJob> {
  const shouldRetry = Number(job.attempt_count ?? 0) < Number(job.max_attempts ?? 3);
  return updateAnalysisJob({
    userId: job.user_id,
    id: job.id,
    updates: {
      status: shouldRetry ? "queued" : "failed",
      failed_at: options?.failedAt ?? new Date().toISOString(),
      error_code: error.code,
      error_message_safe: error.message,
      attempt_count: Number(job.attempt_count ?? 0) + 1,
    },
    useAdminDatabase: true,
  });
}

export async function markAnalysisJobStale(job: AnalysisJob): Promise<AnalysisJob> {
  return updateAnalysisJob({
    userId: job.user_id,
    id: job.id,
    updates: {
      status: "stale",
      stale_at: new Date().toISOString(),
      error_code: "STALE_HEAD",
      error_message_safe: "The pull request head changed while this analysis was running.",
    },
    useAdminDatabase: true,
  });
}

async function cancelAnalysisJob(job: AnalysisJob, code: string, message: string): Promise<AnalysisExecutionResult> {
  const cancelled = await updateAnalysisJob({
    userId: job.user_id,
    id: job.id,
    updates: {
      status: "cancelled",
      completed_at: new Date().toISOString(),
      error_code: code,
      error_message_safe: message,
    },
    useAdminDatabase: true,
  });
  return { ok: false, job: cancelled, reason: code };
}

export async function executeAnalysisJob(job: AnalysisJob, options?: { traceId?: string }): Promise<AnalysisExecutionResult> {
  const supabase = createAdminClient();
  const { data: pullRequest, error: pullRequestError } = await supabase
    .from("pull_requests")
    .select("number, repository_id")
    .eq("id", job.pull_request_id)
    .eq("user_id", job.user_id)
    .maybeSingle();
  const { data: repository, error: repositoryError } = pullRequest?.repository_id
    ? await supabase
      .from("repositories")
      .select("owner, name, github_repository_id, is_active, github_access_status, github_verified_at")
      .eq("id", pullRequest.repository_id)
      .eq("user_id", job.user_id)
      .maybeSingle()
    : { data: null, error: null };
  if (pullRequestError || repositoryError) {
    const failed = await markAnalysisJobFailed(job, { code: "JOB_CONTEXT_LOOKUP_FAILED", message: "The analysis job context could not be loaded." });
    return { ok: false, job: failed, reason: "JOB_CONTEXT_LOOKUP_FAILED" };
  }
  if (!pullRequest || !repository || typeof pullRequest.number !== "number" ||
    pullRequest.repository_id !== job.repository_id) {
    const failed = await markAnalysisJobFailed(job, { code: "JOB_CONTEXT_MISSING", message: "The analysis job is missing repository or installation context." });
    return { ok: false, job: failed, reason: "JOB_CONTEXT_MISSING" };
  }
  if (!repository.is_active || repository.github_access_status !== "connected" || !repository.github_verified_at) {
    return cancelAnalysisJob(job, "REPOSITORY_INACTIVE", "Repository access was suspended before this analysis ran.");
  }

  let billing;
  try {
    billing = await getBillingSnapshot(job.user_id, { useAdmin: true });
  } catch {
    const failed = await markAnalysisJobFailed(job, { code: "BILLING_LOOKUP_FAILED", message: "Repository entitlement could not be verified." });
    return { ok: false, job: failed, reason: "BILLING_LOOKUP_FAILED" };
  }
  const repositoryLimit = getPlanDefinition(billing.plan).repositoryLimit;
  const { data: activeRepositories, error: activeRepositoriesError } = await supabase
    .from("repositories")
    .select("github_repository_id")
    .eq("user_id", job.user_id)
    .eq("is_active", true)
    .eq("github_access_status", "connected")
    .not("github_verified_at", "is", null);
  if (activeRepositoriesError) {
    const failed = await markAnalysisJobFailed(job, { code: "REPOSITORY_ENTITLEMENT_LOOKUP_FAILED", message: "Repository entitlement could not be verified." });
    return { ok: false, job: failed, reason: "REPOSITORY_ENTITLEMENT_LOOKUP_FAILED" };
  }
  const activeRepositoryCount = new Set((activeRepositories ?? [])
    .map((activeRepository) => Number(activeRepository.github_repository_id))).size;
  if (repositoryLimit !== null && activeRepositoryCount > repositoryLimit) {
    return cancelAnalysisJob(job, "REPOSITORY_LIMIT_EXCEEDED", "Analysis paused because active repositories exceed the current plan limit.");
  }

  const { data: links, error: linksError } = await supabase
    .from("github_installation_repositories")
    .select("github_installation_id")
    .eq("user_id", job.user_id)
    .eq("github_repository_id", Number(repository.github_repository_id));
  if (linksError) {
    const failed = await markAnalysisJobFailed(job, { code: "INSTALLATION_LOOKUP_FAILED", message: "Repository installation access could not be verified." });
    return { ok: false, job: failed, reason: "INSTALLATION_LOOKUP_FAILED" };
  }
  const installationIds = Array.from(new Set((links ?? []).map((link) => Number(link.github_installation_id))));
  const { data: installations, error: installationsError } = installationIds.length
    ? await supabase
      .from("github_installations")
      .select("github_installation_id, github_account_login, permissions")
      .eq("user_id", job.user_id)
      .eq("status", "active")
      .in("github_installation_id", installationIds)
    : { data: [], error: null };
  if (installationsError) {
    const failed = await markAnalysisJobFailed(job, { code: "INSTALLATION_LOOKUP_FAILED", message: "Repository installation access could not be verified." });
    return { ok: false, job: failed, reason: "INSTALLATION_LOOKUP_FAILED" };
  }
  const eligibleInstallations = (installations ?? []).filter((installation) => {
    const permissions = (installation.permissions ?? {}) as Record<string, string>;
    return permissions.pull_requests === "read" || permissions.pull_requests === "write";
  });
  if (eligibleInstallations.length === 0) {
    return cancelAnalysisJob(job, "REPOSITORY_ACCESS_UNAVAILABLE", "No active GitHub App installation can access this repository.");
  }

  try {
    let accessToken: Awaited<ReturnType<typeof createGitHubAppInstallationAccessToken>> | null = null;
    let selectedInstallation: (typeof eligibleInstallations)[number] | null = null;
    for (const installation of eligibleInstallations) {
      try {
        accessToken = await createGitHubAppInstallationAccessToken(
          Number(installation.github_installation_id),
          [Number(repository.github_repository_id)],
        );
        selectedInstallation = installation;
        break;
      } catch {
        continue;
      }
    }
    if (!accessToken || !selectedInstallation) {
      throw new Error("No eligible GitHub App installation token could be created");
    }

    const integration: AuthenticatedGitHubIntegration = {
      userId: job.user_id,
      providerToken: accessToken.token,
      githubLogin: selectedInstallation.github_account_login ?? null,
      installationId: Number(selectedInstallation.github_installation_id),
      authMode: "session",
    };
    const context = await getPullRequestAnalysisContext(integration, repository.owner, repository.name, pullRequest.number);
    const { data: stillActiveRepository, error: activeCheckError } = await supabase
      .from("repositories")
      .select("id")
      .eq("id", job.repository_id)
      .eq("user_id", job.user_id)
      .eq("is_active", true)
      .eq("github_access_status", "connected")
      .not("github_verified_at", "is", null)
      .maybeSingle();
    if (activeCheckError) throw new Error("Repository access could not be re-verified before analysis");
    if (!stillActiveRepository) {
      return cancelAnalysisJob(job, "REPOSITORY_INACTIVE", "Repository access was suspended before this analysis ran.");
    }

    const result = await analyzePullRequestIntelligence(integration, {
      userId: job.user_id,
      repositoryOwner: repository.owner,
      repositoryName: repository.name,
      pullRequestNumber: pullRequest.number,
      triggerType: job.trigger_type,
      headSha: job.head_sha,
      baseSha: job.base_sha,
      useAdminDatabase: true,
      traceId: options?.traceId,
      context,
    });
    if (!result.ok) {
      const failed = await markAnalysisJobFailed(job, { code: `ANALYSIS_${result.error.toUpperCase()}`, message: result.error });
      return { ok: false, job: failed, reason: result.error };
    }
    const completed = await markAnalysisJobCompleted(job, { analysisRunId: result.persisted.ok ? result.persisted.analysisId : null });
    return { ok: true, job: completed };
  } catch (error) {
    const failed = await markAnalysisJobFailed(job, { code: "ANALYSIS_EXECUTION_FAILED", message: error instanceof Error ? error.message : "Analysis execution failed" });
    return { ok: false, job: failed, reason: "ANALYSIS_EXECUTION_FAILED" };
  }
}

export async function getAnalysisJobForExecution(jobId: string, userId: string): Promise<AnalysisJob | null> {
  return getAnalysisJob({ userId, id: jobId, useAdminDatabase: true });
}

export async function claimAnalysisJob(jobId: string, userId: string): Promise<AnalysisJob | null> {
  const job = await getAnalysisJobForExecution(jobId, userId);
  if (!job || job.status !== "queued") return job;
  return transitionAnalysisJob({
    job,
    to: "running",
    userId,
    timestamp: new Date().toISOString(),
    useAdminDatabase: true,
  });
}

export async function queueAnalysisForPullRequest(input: {
  userId: string;
  repositoryId: string;
  pullRequestId: string;
  headSha: string;
  baseSha?: string | null;
  triggerType: "manual" | "pr_opened" | "pr_synchronized" | "pr_reopened";
  useAdminDatabase?: boolean;
}): Promise<AnalysisJob> {
  const job = createAnalysisJob({
    user_id: input.userId,
    repository_id: input.repositoryId,
    pull_request_id: input.pullRequestId,
    trigger_type: input.triggerType,
    status: "queued",
    head_sha: input.headSha,
    base_sha: input.baseSha ?? null,
    max_attempts: 3,
    priority: "normal",
  });

  const existing = await getAnalysisJobByIdempotencyKey({
    userId: input.userId,
    repositoryId: input.repositoryId,
    pullRequestId: input.pullRequestId,
    headSha: input.headSha,
    analysisVersion: "v1",
    useAdminDatabase: input.useAdminDatabase,
    triggerType: input.triggerType,
  });

  if (existing) {
    return existing;
  }

  return (await import("@/lib/analysis/analysis-jobs-repository")).createAnalysisJob({
    job,
    userId: input.userId,
    repositoryId: input.repositoryId,
    pullRequestId: input.pullRequestId,
    headSha: input.headSha,
    analysisVersion: "v1",
    useAdminDatabase: input.useAdminDatabase,
  });
}
