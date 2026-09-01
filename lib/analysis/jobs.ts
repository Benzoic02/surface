export const ANALYSIS_JOB_STATUSES = ["queued", "running", "completed", "failed", "stale", "cancelled"] as const;
export type AnalysisJobTriggerType = "manual" | "pr_opened" | "pr_synchronized" | "pr_reopened" | "benchmark" | "reanalysis";
export type AnalysisJobStatus = (typeof ANALYSIS_JOB_STATUSES)[number];
export type AnalysisJobPriority = "low" | "normal" | "high";

export type AnalysisJob = {
  id: string;
  user_id: string;
  repository_id: string;
  pull_request_id: string;
  trigger_type: AnalysisJobTriggerType;
  status: AnalysisJobStatus;
  requested_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  failed_at?: string | null;
  stale_at?: string | null;
  error_code?: string | null;
  error_message_safe?: string | null;
  analysis_run_id?: string | null;
  idempotency_key?: string | null;
  head_sha?: string | null;
  base_sha?: string | null;
  attempt_count?: number;
  max_attempts?: number;
  priority?: AnalysisJobPriority;
  analysis_version?: string;
  created_at?: string | null;
  updated_at?: string | null;
};

export type SurfaceRepositoryEventType =
  | "pull_request.opened"
  | "pull_request.synchronize"
  | "pull_request.reopened"
  | "pull_request.closed"
  | "pull_request.edited"
  | "pull_request.labeled";

export type SurfaceRepositoryEvent = {
  event_id: string;
  delivery_id?: string;
  provider: "github" | "local" | "manual";
  source?: "github" | "local" | "manual";
  event_type: SurfaceRepositoryEventType;
  repository_external_id: string;
  repository_full_name: string;
  pull_request_number: number;
  pull_request_external_id: string;
  head_sha: string;
  base_sha: string;
  received_at: string;
};

export type AnalysisJobQueue = {
  enqueue(job: AnalysisJob): Promise<AnalysisJob>;
  claim(jobId: string, workerId: string): Promise<AnalysisJob>;
  complete(jobId: string, update?: Partial<Pick<AnalysisJob, "analysis_run_id" | "completed_at" | "status">>): Promise<AnalysisJob>;
  fail(jobId: string, error: { code: string; message: string }): Promise<AnalysisJob>;
  cancel(jobId: string): Promise<AnalysisJob>;
};

export class AnalysisJobTransitionError extends Error {
  constructor(from: AnalysisJobStatus, to: AnalysisJobStatus) {
    super(`Invalid state transition: ${from} -> ${to}`);
    this.name = "AnalysisJobTransitionError";
  }
}

export function assertValidTransition(from: AnalysisJobStatus, to: AnalysisJobStatus): void {
  const validMap: Record<AnalysisJobStatus, AnalysisJobStatus[]> = {
    queued: ["running", "completed", "failed", "stale", "cancelled"],
    running: ["completed", "failed", "stale"],
    completed: [],
    failed: [],
    stale: [],
    cancelled: [],
  };

  if (!validMap[from]?.includes(to)) {
    throw new AnalysisJobTransitionError(from, to);
  }
}

export function transitionAnalysisJobStatus(job: AnalysisJob, to: AnalysisJobStatus, timestamp = new Date().toISOString()): AnalysisJob {
  assertValidTransition(job.status, to);

  const next: AnalysisJob = {
    ...job,
    status: to,
    updated_at: timestamp,
  } as AnalysisJob;

  if (to === "running") {
    next.started_at = job.started_at ?? timestamp;
  }

  if (to === "completed") {
    next.completed_at = job.completed_at ?? timestamp;
  }

  if (to === "failed") {
    next.failed_at = job.failed_at ?? timestamp;
  }

  if (to === "stale") {
    next.stale_at = job.stale_at ?? timestamp;
  }

  if (to === "cancelled") {
    next.completed_at = job.completed_at ?? timestamp;
  }

  return next;
}

export function buildAnalysisJobIdempotencyKey(input: {
  repository_id: string;
  pull_request_id: string;
  head_sha: string;
  trigger_type: AnalysisJobTriggerType;
  analysis_version?: string;
}) {
  return [input.repository_id, input.pull_request_id, input.head_sha, input.analysis_version ?? "v1", input.trigger_type].join(":");
}

export function createAnalysisJob(input: {
  user_id: string;
  repository_id: string;
  pull_request_id: string;
  trigger_type: AnalysisJobTriggerType;
  status?: AnalysisJobStatus;
  head_sha?: string | null;
  base_sha?: string | null;
  analysis_run_id?: string | null;
  max_attempts?: number;
  priority?: AnalysisJobPriority;
  analysis_version?: string;
}): AnalysisJob {
  return {
    id: `job-${Math.random().toString(36).slice(2, 10)}`,
    user_id: input.user_id,
    repository_id: input.repository_id,
    pull_request_id: input.pull_request_id,
    trigger_type: input.trigger_type,
    status: input.status ?? "queued",
    requested_at: new Date().toISOString(),
    started_at: null,
    completed_at: null,
    failed_at: null,
    stale_at: null,
    analysis_run_id: input.analysis_run_id ?? null,
    head_sha: input.head_sha ?? null,
    base_sha: input.base_sha ?? null,
    max_attempts: input.max_attempts ?? 3,
    attempt_count: 0,
    priority: input.priority ?? "normal",
    analysis_version: input.analysis_version ?? "v1",
    idempotency_key: buildAnalysisJobIdempotencyKey({
      repository_id: input.repository_id,
      pull_request_id: input.pull_request_id,
      head_sha: input.head_sha ?? "",
      trigger_type: input.trigger_type,
      analysis_version: input.analysis_version ?? "v1",
    }),
  };
}

export function isAnalysisStale(analyzedHeadSha: string | null | undefined, currentHeadSha: string | null | undefined): boolean {
  return Boolean(analyzedHeadSha && currentHeadSha && analyzedHeadSha !== currentHeadSha);
}

export function classifyRetryableAnalysisFailure(input: { status?: number; code?: string; message?: string }): boolean {
  if (typeof input.status === "number") {
    if (input.status === 429 || input.status === 500 || input.status === 502 || input.status === 503 || input.status === 504) return true;
    return false;
  }

  if (typeof input.code === "string") {
    const retryableCodes = ["provider_timeout", "provider_unavailable", "rate_limited", "transient_provider_error"];
    return retryableCodes.includes(input.code);
  }

  return Boolean(input.message && /rate limit|timeout|temporar|unavailable|5\d\d/i.test(input.message));
}

export function buildLatestValidAssessment(input: {
  currentHeadSha: string;
  runs: Array<{
    id: string;
    status: AnalysisJobStatus;
    analysis_run_id: string | null;
    head_sha: string | null;
    completed_at: string | null;
    result: { decision: string; score: number } | null;
  }>;
}) {
  const validRuns = input.runs
    .filter((run) => run.status === "completed" && run.analysis_run_id && !isAnalysisStale(run.head_sha, input.currentHeadSha) && run.result)
    .sort((a, b) => new Date(b.completed_at ?? 0).getTime() - new Date(a.completed_at ?? 0).getTime());

  return validRuns[0] ?? null;
}

export function createSurfaceRepositoryEvent(input: {
  provider: SurfaceRepositoryEvent["provider"];
  source?: SurfaceRepositoryEvent["source"];
  event_type: SurfaceRepositoryEvent["event_type"];
  repository_external_id: string;
  repository_full_name: string;
  pull_request_number: number;
  pull_request_external_id: string;
  head_sha: string;
  base_sha: string;
  received_at?: string;
  delivery_id?: string;
}): SurfaceRepositoryEvent {
  return {
    event_id: `evt-${Math.random().toString(36).slice(2, 10)}`,
    delivery_id: input.delivery_id ?? `deliv-${Math.random().toString(36).slice(2, 10)}`,
    provider: input.provider,
    source: input.source ?? input.provider,
    event_type: input.event_type,
    repository_external_id: input.repository_external_id,
    repository_full_name: input.repository_full_name,
    pull_request_number: input.pull_request_number,
    pull_request_external_id: input.pull_request_external_id,
    head_sha: input.head_sha,
    base_sha: input.base_sha,
    received_at: input.received_at ?? new Date().toISOString(),
  };
}

export function shouldScheduleAnalysisForEvent(event: SurfaceRepositoryEvent): boolean {
  switch (event.event_type) {
    case "pull_request.opened":
    case "pull_request.synchronize":
    case "pull_request.reopened":
      return true;
    case "pull_request.edited":
      return event.head_sha.length > 0;
    case "pull_request.closed":
    case "pull_request.labeled":
      return false;
    default:
      return false;
  }
}

export class InMemoryAnalysisJobQueue implements AnalysisJobQueue {
  private jobs = new Map<string, AnalysisJob>();

  async enqueue(job: AnalysisJob) {
    this.jobs.set(job.id, job);
    return { ...job };
  }

  async claim(jobId: string, workerId: string) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    assertValidTransition(job.status, "running");
    const next = transitionAnalysisJobStatus({ ...job, error_code: null, error_message_safe: null }, "running");
    this.jobs.set(jobId, next);
    return { ...next, workerId };
  }

  async complete(jobId: string, update: Partial<Pick<AnalysisJob, "analysis_run_id" | "completed_at" | "status">> = {}) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    assertValidTransition(job.status, "completed");
    const next = transitionAnalysisJobStatus(
      {
        ...job,
        analysis_run_id: update.analysis_run_id ?? job.analysis_run_id ?? null,
      },
      "completed",
    );
    this.jobs.set(jobId, next);
    return { ...next };
  }

  async fail(jobId: string, error: { code: string; message: string }) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    assertValidTransition(job.status, "failed");
    const next = transitionAnalysisJobStatus(
      {
        ...job,
        error_code: error.code,
        error_message_safe: error.message,
      },
      "failed",
    );
    this.jobs.set(jobId, next);
    return { ...next };
  }

  async cancel(jobId: string) {
    const job = this.jobs.get(jobId);
    if (!job) throw new Error(`Unknown job: ${jobId}`);
    assertValidTransition(job.status, "cancelled");
    const next = transitionAnalysisJobStatus(job, "cancelled");
    this.jobs.set(jobId, next);
    return { ...next };
  }
}
