import "server-only";

import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  ANALYSIS_JOB_STATUSES,
  assertValidTransition,
  buildAnalysisJobIdempotencyKey,
  createAnalysisJob as createCanonicalAnalysisJob,
  transitionAnalysisJobStatus,
  type AnalysisJob,
  type AnalysisJobStatus,
  type AnalysisJobTriggerType,
} from "@/lib/analysis/jobs";

const SAFE_ERROR_CODES = [
  "GITHUB_RATE_LIMIT",
  "GITHUB_AUTH",
  "GEMINI_TIMEOUT",
  "GEMINI_RATE_LIMIT",
  "INVALID_PROVIDER_RESPONSE",
  "STALE_HEAD",
  "INCOMPLETE_CONTEXT",
] as const;

type AnalysisJobRow = {
  id: string;
  user_id: string;
  repository_id: string;
  pull_request_id: string;
  trigger_type: AnalysisJobTriggerType;
  head_sha: string | null;
  base_sha: string | null;
  analysis_version: string | null;
  idempotency_key: string | null;
  status: AnalysisJobStatus;
  attempt_count: number | null;
  max_attempts: number | null;
  priority: "low" | "normal" | "high" | null;
  requested_at: string;
  started_at: string | null;
  completed_at: string | null;
  failed_at: string | null;
  stale_at: string | null;
  last_error_code: string | null;
  last_error_safe: string | null;
  analysis_run_id: string | null;
  created_at: string;
  updated_at: string;
};

function normalizeAnalysisJobRow(row: AnalysisJobRow): AnalysisJob {
  return {
    id: row.id,
    user_id: row.user_id,
    repository_id: row.repository_id,
    pull_request_id: row.pull_request_id,
    trigger_type: row.trigger_type,
    head_sha: row.head_sha ?? null,
    base_sha: row.base_sha ?? null,
    analysis_version: row.analysis_version ?? "v1",
    idempotency_key: row.idempotency_key ?? null,
    status: row.status,
    attempt_count: Number(row.attempt_count ?? 0),
    max_attempts: Number(row.max_attempts ?? 3),
    priority: row.priority ?? "normal",
    requested_at: row.requested_at,
    started_at: row.started_at ?? null,
    completed_at: row.completed_at ?? null,
    failed_at: row.failed_at ?? null,
    stale_at: row.stale_at ?? null,
    error_code: row.last_error_code ?? null,
    error_message_safe: row.last_error_safe ?? null,
    analysis_run_id: row.analysis_run_id ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  } as AnalysisJob;
}

function sanitizeErrorCode(code?: string | null) {
  if (!code) {
    return null;
  }

  return SAFE_ERROR_CODES.includes(code as (typeof SAFE_ERROR_CODES)[number]) ? code : null;
}

function sanitizeErrorMessage(message?: string | null) {
  if (!message || typeof message !== "string") {
    return null;
  }

  const trimmed = message.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.length > 500 ? trimmed.slice(0, 500) : trimmed;
}

export async function createAnalysisJob({
  job,
  userId,
  repositoryId,
  pullRequestId,
  headSha,
  analysisVersion,
  useAdminDatabase,
}: {
  job?: AnalysisJob;
  userId: string;
  repositoryId: string;
  pullRequestId: string;
  headSha?: string | null;
  analysisVersion?: string;
  useAdminDatabase?: boolean;
}): Promise<AnalysisJob> {
  const supabase = useAdminDatabase ? createAdminClient() : await createClient();
  const canonicalJob = job ?? createCanonicalAnalysisJob({
    user_id: userId,
    repository_id: repositoryId,
    pull_request_id: pullRequestId,
    trigger_type: "manual",
    status: "queued",
    head_sha: headSha ?? null,
    analysis_version: analysisVersion ?? "v1",
  });

  const idempotencyKey = canonicalJob.idempotency_key ?? buildAnalysisJobIdempotencyKey({
    repository_id: repositoryId,
    pull_request_id: pullRequestId,
    head_sha: headSha ?? canonicalJob.head_sha ?? "",
    trigger_type: canonicalJob.trigger_type,
    analysis_version: analysisVersion ?? canonicalJob.analysis_version ?? "v1",
  });

  const existing = await getAnalysisJobByIdempotencyKey({
    userId,
    repositoryId,
    pullRequestId,
    headSha: headSha ?? canonicalJob.head_sha ?? null,
    analysisVersion: analysisVersion ?? canonicalJob.analysis_version ?? "v1",
    triggerType: canonicalJob.trigger_type,
    useAdminDatabase,
  });

  if (existing) {
    return existing;
  }

  const row = {
    id: canonicalJob.id,
    user_id: userId,
    repository_id: repositoryId,
    pull_request_id: pullRequestId,
    trigger_type: canonicalJob.trigger_type,
    head_sha: canonicalJob.head_sha ?? headSha ?? null,
    base_sha: canonicalJob.base_sha ?? null,
    analysis_version: analysisVersion ?? canonicalJob.analysis_version ?? "v1",
    idempotency_key: idempotencyKey,
    status: canonicalJob.status ?? "queued",
    attempt_count: Number(canonicalJob.attempt_count ?? 0),
    max_attempts: Number(canonicalJob.max_attempts ?? 3),
    priority: canonicalJob.priority ?? "normal",
    requested_at: canonicalJob.requested_at,
    started_at: canonicalJob.started_at ?? null,
    completed_at: canonicalJob.completed_at ?? null,
    failed_at: canonicalJob.failed_at ?? null,
    stale_at: canonicalJob.stale_at ?? null,
    last_error_code: sanitizeErrorCode(canonicalJob.error_code),
    last_error_safe: sanitizeErrorMessage(canonicalJob.error_message_safe),
    analysis_run_id: canonicalJob.analysis_run_id ?? null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  } satisfies Partial<AnalysisJobRow>;

  const { data, error } = await supabase
    .from("analysis_jobs")
    .insert([row])
    .select("*")
    .single();

  if (error) {
    if (error.code === "23505") {
      const deduped = await getAnalysisJobByIdempotencyKey({
        userId,
        repositoryId,
        pullRequestId,
        headSha: headSha ?? canonicalJob.head_sha ?? null,
        analysisVersion: analysisVersion ?? canonicalJob.analysis_version ?? "v1",
        triggerType: canonicalJob.trigger_type,
        useAdminDatabase,
      });
      if (deduped) {
        return deduped;
      }
    }
    throw new Error(`analysis job persistence failed: ${error.message}`);
  }

  return normalizeAnalysisJobRow(data as AnalysisJobRow);
}

export async function getAnalysisJob({ userId, id, useAdminDatabase }: { userId: string; id: string; useAdminDatabase?: boolean }): Promise<AnalysisJob | null> {
  const supabase = useAdminDatabase ? createAdminClient() : await createClient();
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("user_id", userId)
    .eq("id", id)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return normalizeAnalysisJobRow(data as AnalysisJobRow);
}

export async function getAnalysisJobByIdempotencyKey({
  userId,
  repositoryId,
  pullRequestId,
  headSha,
  analysisVersion,
  triggerType,
  useAdminDatabase,
}: {
  userId: string;
  repositoryId: string;
  pullRequestId: string;
  headSha?: string | null;
  analysisVersion?: string;
  triggerType: AnalysisJobTriggerType;
  useAdminDatabase?: boolean;
}): Promise<AnalysisJob | null> {
  const supabase = useAdminDatabase ? createAdminClient() : await createClient();
  const key = buildAnalysisJobIdempotencyKey({
    repository_id: repositoryId,
    pull_request_id: pullRequestId,
    head_sha: headSha ?? "",
    trigger_type: triggerType,
    analysis_version: analysisVersion ?? "v1",
  });

  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("user_id", userId)
    .eq("repository_id", repositoryId)
    .eq("pull_request_id", pullRequestId)
    .eq("idempotency_key", key)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return normalizeAnalysisJobRow(data as AnalysisJobRow);
}

export async function updateAnalysisJob({
  userId,
  id,
  updates,
  useAdminDatabase,
}: {
  userId: string;
  id: string;
  updates: Partial<Pick<AnalysisJob, "status" | "started_at" | "completed_at" | "failed_at" | "stale_at" | "error_code" | "error_message_safe" | "analysis_run_id" | "attempt_count" | "max_attempts" | "priority" | "head_sha" | "base_sha" | "analysis_version">>;
  useAdminDatabase?: boolean;
}): Promise<AnalysisJob> {
  const supabase = useAdminDatabase ? createAdminClient() : await createClient();
  const existing = await getAnalysisJob({ userId, id, useAdminDatabase });
  if (!existing) {
    throw new Error(`Unknown job: ${id}`);
  }

  if (updates.status && existing.status !== updates.status) {
    assertValidTransition(existing.status, updates.status);
  }

  const payload: Record<string, unknown> = {
    ...updates,
    last_error_code: sanitizeErrorCode(updates.error_code ?? null),
    last_error_safe: sanitizeErrorMessage(updates.error_message_safe ?? null),
    updated_at: new Date().toISOString(),
  };

  delete payload.error_code;
  delete payload.error_message_safe;

  const { data, error } = await supabase
    .from("analysis_jobs")
    .update(payload)
    .eq("id", id)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`analysis job update failed: ${error?.message ?? "unknown_error"}`);
  }

  return normalizeAnalysisJobRow(data as AnalysisJobRow);
}

export async function claimQueuedAnalysisJob({
  job,
  userId,
  timestamp = new Date().toISOString(),
}: {
  job: AnalysisJob;
  userId: string;
  timestamp?: string;
}): Promise<AnalysisJob | null> {
  const next = transitionAnalysisJobStatus(job, "running", timestamp);
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("analysis_jobs")
    .update({
      status: next.status,
      started_at: next.started_at,
      attempt_count: Number(job.attempt_count ?? 0) + 1,
      last_error_code: sanitizeErrorCode(next.error_code),
      last_error_safe: sanitizeErrorMessage(next.error_message_safe),
      updated_at: timestamp,
    })
    .eq("id", job.id)
    .eq("user_id", userId)
    .eq("status", "queued")
    .select("*")
    .maybeSingle();

  if (error) {
    throw new Error(`analysis job claim failed: ${error.message}`);
  }

  return data ? normalizeAnalysisJobRow(data as AnalysisJobRow) : null;
}

export async function transitionAnalysisJob({
  job,
  to,
  userId,
  timestamp,
  useAdminDatabase,
}: {
  job: AnalysisJob;
  to: AnalysisJobStatus;
  userId: string;
  timestamp?: string;
  useAdminDatabase?: boolean;
}): Promise<AnalysisJob> {
  const next = transitionAnalysisJobStatus(job, to, timestamp ?? new Date().toISOString());
  const nextAttemptCount = to === "running" && job.status === "queued" ? Number(job.attempt_count ?? 0) + 1 : Number(next.attempt_count ?? job.attempt_count ?? 0);

  const updated = {
    ...next,
    attempt_count: nextAttemptCount,
    error_code: sanitizeErrorCode(next.error_code),
    error_message_safe: sanitizeErrorMessage(next.error_message_safe),
  };

  const persisted = await updateAnalysisJob({
    userId,
    id: job.id,
    updates: {
      status: updated.status,
      started_at: updated.started_at,
      completed_at: updated.completed_at,
      failed_at: updated.failed_at,
      stale_at: updated.stale_at,
      error_code: updated.error_code,
      error_message_safe: updated.error_message_safe,
      attempt_count: updated.attempt_count,
      analysis_run_id: updated.analysis_run_id,
      head_sha: updated.head_sha,
      base_sha: updated.base_sha,
      analysis_version: updated.analysis_version,
    },
    useAdminDatabase,
  });

  return persisted;
}

export async function listAnalysisJobsForPullRequest({ userId, pullRequestId }: { userId: string; pullRequestId: string }): Promise<AnalysisJob[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("user_id", userId)
    .eq("pull_request_id", pullRequestId)
    .order("created_at", { ascending: false });

  if (error || !data) {
    return [];
  }

  return (data as AnalysisJobRow[]).map(normalizeAnalysisJobRow);
}

export async function getActiveAnalysisJob({ userId, pullRequestId }: { userId: string; pullRequestId: string }): Promise<AnalysisJob | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("*")
    .eq("user_id", userId)
    .eq("pull_request_id", pullRequestId)
    .in("status", ["queued", "running"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return normalizeAnalysisJobRow(data as AnalysisJobRow);
}

export async function getAnalysisHistory({ userId, pullRequestId }: { userId: string; pullRequestId: string }): Promise<AnalysisJob[]> {
  const jobs = await listAnalysisJobsForPullRequest({ userId, pullRequestId });
  return [...jobs].sort((a, b) => new Date(b.created_at ?? 0).getTime() - new Date(a.created_at ?? 0).getTime());
}

export async function getLatestValidAssessment({
  userId,
  pullRequestId,
}: {
  userId: string;
  pullRequestId: string;
}): Promise<{ kind: "current" | "historical" | "stale" | "failed" | "incomplete"; job: AnalysisJob } | null> {
  const jobs = await listAnalysisJobsForPullRequest({ userId, pullRequestId });
  if (jobs.length === 0) {
    return null;
  }

  const latest = jobs[0];

  if (latest.status === "stale") {
    return { kind: "stale", job: latest };
  }

  if (latest.status === "failed") {
    return { kind: "failed", job: latest };
  }

  if (latest.status === "completed" && latest.analysis_run_id) {
    return { kind: "current", job: latest };
  }

  const priorSuccessful = jobs.find((job) => job.status === "completed" && job.analysis_run_id !== null);
  if (priorSuccessful) {
    return { kind: "historical", job: priorSuccessful };
  }

  return { kind: "incomplete", job: latest };
}

export async function getLatestValidAssessmentForPullRequest(
  pullRequestId: string,
  userId?: string,
): Promise<{ kind: "current" | "historical" | "stale" | "failed" | "incomplete"; job: AnalysisJob } | null> {
  if (!userId) {
    return null;
  }

  return getLatestValidAssessment({ userId, pullRequestId });
}

export async function getAnalysisHistoryForPullRequest(
  pullRequestId: string,
  userId?: string,
): Promise<AnalysisJob[]> {
  if (!userId) {
    return [];
  }

  return getAnalysisHistory({ userId, pullRequestId });
}

export function buildJobIdempotencyKey(input: {
  repositoryId: string;
  pullRequestId: string;
  headSha: string;
  triggerType: AnalysisJobTriggerType;
  analysisVersion?: string;
}) {
  return buildAnalysisJobIdempotencyKey({
    repository_id: input.repositoryId,
    pull_request_id: input.pullRequestId,
    head_sha: input.headSha,
    trigger_type: input.triggerType,
    analysis_version: input.analysisVersion ?? "v1",
  });
}

export { ANALYSIS_JOB_STATUSES, assertValidTransition };
