import { describe, expect, it } from "vitest";
import {
  AnalysisJobQueue,
  InMemoryAnalysisJobQueue,
  assertValidTransition,
  buildAnalysisJobIdempotencyKey,
  buildLatestValidAssessment,
  classifyRetryableAnalysisFailure,
  createAnalysisJob,
  createSurfaceRepositoryEvent,
  isAnalysisStale,
} from "@/lib/analysis/jobs";

describe("analysis pipeline foundation", () => {
  it("creates and transitions jobs through lifecycle states", async () => {
    const queue: AnalysisJobQueue = new InMemoryAnalysisJobQueue();
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_opened",
      status: "queued",
      head_sha: "abc123",
      base_sha: "def456",
    });

    expect(job.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const queued = await queue.enqueue(job);
    expect(queued.status).toBe("queued");

    const claimed = await queue.claim(queued.id, "worker-1");
    expect(claimed.status).toBe("running");

    const completed = await queue.complete(claimed.id, { analysis_run_id: "run-1" });
    expect(completed.status).toBe("completed");
    expect(completed.analysis_run_id).toBe("run-1");

    expect(() => assertValidTransition("completed", "running")).toThrow();
  });

  it("prevents duplicate active jobs for the same PR and head SHA", () => {
    const first = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "abc123",
      trigger_type: "pr_synchronized",
    });
    const second = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "abc123",
      trigger_type: "pr_synchronized",
    });
    const differentHead = buildAnalysisJobIdempotencyKey({
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      head_sha: "def456",
      trigger_type: "pr_synchronized",
    });

    expect(first).toBe(second);
    expect(first).not.toBe(differentHead);
  });

  it("detects stale analysis when the PR head changes", () => {
    expect(isAnalysisStale("abc123", "abc123")).toBe(false);
    expect(isAnalysisStale("abc123", "def456")).toBe(true);
  });

  it("classifies retryable failures and stops non-retryable ones", () => {
    expect(classifyRetryableAnalysisFailure({ status: 429, message: "API rate limit exceeded" })).toBe(true);
    expect(classifyRetryableAnalysisFailure({ status: 503, message: "temporary outage" })).toBe(true);
    expect(classifyRetryableAnalysisFailure({ status: 401, message: "bad credentials" })).toBe(false);
    expect(classifyRetryableAnalysisFailure({ code: "malformed_output", message: "bad provider output" })).toBe(false);
  });

  it("builds a canonical latest-valid assessment from completed, non-stale runs", () => {
    const assessment = buildLatestValidAssessment({
      currentHeadSha: "final-head",
      runs: [
        {
          id: "job-1",
          status: "completed",
          analysis_run_id: "run-1",
          head_sha: "old-head",
          completed_at: "2025-01-01T00:00:00.000Z",
          result: { decision: "review", score: 0.7 },
        },
        {
          id: "job-2",
          status: "completed",
          analysis_run_id: "run-2",
          head_sha: "final-head",
          completed_at: "2025-01-02T00:00:00.000Z",
          result: { decision: "must_review", score: 0.95 },
        },
        {
          id: "job-3",
          status: "failed",
          analysis_run_id: "run-3",
          head_sha: "final-head",
          completed_at: "2025-01-03T00:00:00.000Z",
          result: null,
        },
      ],
    });

    expect(assessment).not.toBeNull();
    expect(assessment?.analysis_run_id).toBe("run-2");
    expect(assessment?.result).not.toBeNull();
    expect(assessment?.result?.decision).toBe("must_review");
  });

  it("creates validated provider-independent repository events", () => {
    const event = createSurfaceRepositoryEvent({
      provider: "github",
      event_type: "pull_request.opened",
      repository_external_id: "repo-42",
      repository_full_name: "acme/demo",
      pull_request_number: 7,
      pull_request_external_id: "pr-7",
      head_sha: "h1",
      base_sha: "b1",
      received_at: "2025-01-01T00:00:00.000Z",
    });

    expect(event.event_type).toBe("pull_request.opened");
    expect(event.event_id).toBeTruthy();
    expect(event.repository_full_name).toBe("acme/demo");
  });
});
