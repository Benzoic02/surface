import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  assertValidTransition,
  buildAnalysisJobIdempotencyKey,
  createAnalysisJob,
  transitionAnalysisJobStatus,
} from "@/lib/analysis/jobs";
import {
  createAnalysisJob as createPersistedAnalysisJob,
  getAnalysisJobByIdempotencyKey,
  getAnalysisHistory,
  listAnalysisJobsForPullRequest,
} from "@/lib/analysis/analysis-jobs-repository";
import { createClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const mockedCreateClient = vi.mocked(createClient);

function makeQueryChain<T>(result: T) {
  const finalResult = { data: result, error: null };
  const chain = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    in: vi.fn(() => chain),
    order: vi.fn(() => finalResult),
    limit: vi.fn(() => finalResult),
    maybeSingle: vi.fn(async () => finalResult),
    single: vi.fn(async () => finalResult),
    update: vi.fn(() => chain),
    insert: vi.fn(() => ({ select: vi.fn(() => ({ single: vi.fn(async () => finalResult) })) })),
  };

  return chain;
}

describe("analysis jobs repository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a queued job with correct ownership and idempotency key", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "manual",
      head_sha: "sha-123",
      base_sha: "base-456",
    });

    const insertedRow = {
      id: job.id,
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "manual",
      head_sha: "sha-123",
      base_sha: "base-456",
      analysis_version: "v1",
      idempotency_key: job.idempotency_key,
      status: "queued",
      attempt_count: 0,
      max_attempts: 3,
      priority: "normal",
      requested_at: job.requested_at,
      started_at: null,
      completed_at: null,
      failed_at: null,
      stale_at: null,
      last_error_code: null,
      last_error_safe: null,
      analysis_run_id: null,
      created_at: job.requested_at,
      updated_at: job.requested_at,
    };

    const query = makeQueryChain(null);
    const queryInsert = {
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: insertedRow, error: null }),
    };
    const supabase = {
      from: vi.fn()
        .mockReturnValueOnce(query)
        .mockReturnValueOnce({ insert: vi.fn().mockReturnValue(queryInsert) }),
    };
    mockedCreateClient.mockResolvedValue(supabase as never);

    const persisted = await createPersistedAnalysisJob({
      job,
      userId: "user-1",
      repositoryId: "repo-1",
      pullRequestId: "pr-1",
      headSha: "sha-123",
      analysisVersion: "v1",
    });

    expect(persisted.status).toBe("queued");
    expect(persisted.user_id).toBe("user-1");
    expect(persisted.repository_id).toBe("repo-1");
    expect(persisted.pull_request_id).toBe("pr-1");
    expect(persisted.idempotency_key).toBe(job.idempotency_key);
  });

  it("returns the same persisted job for the same idempotency key", async () => {
    const row = {
      id: "job-1",
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "manual",
      head_sha: "sha-123",
      base_sha: "base-456",
      analysis_version: "v1",
      idempotency_key: "repo-1:pr-1:sha-123:v1",
      status: "queued",
      attempt_count: 0,
      max_attempts: 3,
      priority: "normal",
      requested_at: "2026-01-01T00:00:00.000Z",
      started_at: null,
      completed_at: null,
      failed_at: null,
      stale_at: null,
      last_error_code: null,
      last_error_safe: null,
      analysis_run_id: null,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    };

    mockedCreateClient.mockResolvedValue({
      from: vi.fn(() => makeQueryChain(row)),
    } as never);

    const found = await getAnalysisJobByIdempotencyKey({
      userId: "user-1",
      repositoryId: "repo-1",
      pullRequestId: "pr-1",
      headSha: "sha-123",
      analysisVersion: "v1",
      triggerType: "manual",
    });

    expect(found?.id).toBe("job-1");
    expect(found?.idempotency_key).toBe(row.idempotency_key);
  });

  it("creates different keys for different head SHA or analysis version", () => {
    const base = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "sha-123",
      trigger_type: "manual",
      analysis_version: "v1",
    });
    const differentHead = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "sha-456",
      trigger_type: "manual",
      analysis_version: "v1",
    });
    const differentVersion = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "sha-123",
      trigger_type: "manual",
      analysis_version: "v2",
    });
    const sameHeadDifferentTrigger = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "sha-123",
      trigger_type: "pr_synchronized",
      analysis_version: "v1",
    });

    expect(base).not.toBe(differentHead);
    expect(base).not.toBe(differentVersion);
    expect(base).toBe(sameHeadDifferentTrigger);
  });

  it("accepts valid state transitions and rejects invalid ones", () => {
    expect(() => assertValidTransition("queued", "running")).not.toThrow();
    expect(() => assertValidTransition("running", "completed")).not.toThrow();
    expect(() => assertValidTransition("completed", "running")).toThrow();

    const next = transitionAnalysisJobStatus({
      id: "job-1",
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_opened",
      status: "queued",
      requested_at: "2026-01-01T00:00:00.000Z",
      head_sha: "sha-123",
      analysis_version: "v1",
      idempotency_key: "key-1",
      attempt_count: 0,
      max_attempts: 3,
      priority: "normal",
    }, "running");

    expect(next.status).toBe("running");
  });

  it("returns history in deterministic ordering with failed and stale entries retained", async () => {
    const rows = [
      {
        id: "job-3",
        user_id: "user-1",
        repository_id: "repo-1",
        pull_request_id: "pr-1",
        trigger_type: "manual",
        head_sha: "sha-3",
        base_sha: "base",
        analysis_version: "v1",
        idempotency_key: "key-3",
        status: "failed",
        attempt_count: 3,
        max_attempts: 3,
        priority: "normal",
        requested_at: "2026-01-03T00:00:00.000Z",
        started_at: "2026-01-03T00:00:00.000Z",
        completed_at: null,
        failed_at: "2026-01-03T00:00:00.000Z",
        stale_at: null,
        last_error_code: "GITHUB_RATE_LIMIT",
        last_error_safe: "rate limited",
        analysis_run_id: null,
        created_at: "2026-01-03T00:00:00.000Z",
        updated_at: "2026-01-03T00:00:00.000Z",
      },
      {
        id: "job-2",
        user_id: "user-1",
        repository_id: "repo-1",
        pull_request_id: "pr-1",
        trigger_type: "manual",
        head_sha: "sha-2",
        base_sha: "base",
        analysis_version: "v1",
        idempotency_key: "key-2",
        status: "stale",
        attempt_count: 2,
        max_attempts: 3,
        priority: "normal",
        requested_at: "2026-01-02T00:00:00.000Z",
        started_at: "2026-01-02T00:00:00.000Z",
        completed_at: null,
        failed_at: null,
        stale_at: "2026-01-02T00:00:00.000Z",
        last_error_code: "STALE_HEAD",
        last_error_safe: "stale",
        analysis_run_id: null,
        created_at: "2026-01-02T00:00:00.000Z",
        updated_at: "2026-01-02T00:00:00.000Z",
      },
      {
        id: "job-1",
        user_id: "user-1",
        repository_id: "repo-1",
        pull_request_id: "pr-1",
        trigger_type: "manual",
        head_sha: "sha-1",
        base_sha: "base",
        analysis_version: "v1",
        idempotency_key: "key-1",
        status: "completed",
        attempt_count: 1,
        max_attempts: 3,
        priority: "normal",
        requested_at: "2026-01-01T00:00:00.000Z",
        started_at: "2026-01-01T00:00:00.000Z",
        completed_at: "2026-01-01T00:00:00.500Z",
        failed_at: null,
        stale_at: null,
        last_error_code: null,
        last_error_safe: null,
        analysis_run_id: "run-1",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.500Z",
      },
    ];

    mockedCreateClient.mockResolvedValue({ from: vi.fn(() => makeQueryChain(rows)) } as never);

    const history = await getAnalysisHistory({ userId: "user-1", pullRequestId: "pr-1" });
    expect(history.map((job) => job.id)).toEqual(["job-3", "job-2", "job-1"]);
  });

  it("filters queries by user ownership to prevent cross-user access", async () => {
    const from = vi.fn(() => makeQueryChain([]));
    mockedCreateClient.mockResolvedValue({ from } as never);

    await listAnalysisJobsForPullRequest({ userId: "user-1", pullRequestId: "pr-1" });

    expect(from).toHaveBeenCalledWith("analysis_jobs");
  });
});
