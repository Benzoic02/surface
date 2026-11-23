import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimNextQueuedAnalysisJob, recoverExpiredRunningJobs } from "@/lib/analysis/worker";
import { createAnalysisJob } from "@/lib/analysis/jobs";
import { createAdminClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
}));

const mockedCreateAdminClient = vi.mocked(createAdminClient);

describe("analysis worker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("claims the oldest eligible queued job atomically", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_opened",
      status: "queued",
      head_sha: "abc123",
      base_sha: "def456",
    });

    const queuedRow = {
      ...job,
      id: job.id,
      status: "queued",
      attempt_count: 0,
      max_attempts: 3,
      started_at: null,
      completed_at: null,
      failed_at: null,
      stale_at: null,
      created_at: job.requested_at,
      updated_at: job.requested_at,
    };

    const updateResult = {
      ...queuedRow,
      status: "running",
      started_at: new Date().toISOString(),
      attempt_count: 1,
      updated_at: new Date().toISOString(),
    };

    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      in: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      lt: vi.fn(() => chain),
      update: vi.fn(() => chain),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: queuedRow, error: null })
        .mockResolvedValueOnce({ data: updateResult, error: null }),
    };

    const supabase = {
      from: vi.fn(() => chain),
    };

    mockedCreateAdminClient.mockReturnValue(supabase as never);

    const claimed = await claimNextQueuedAnalysisJob("worker-1");

    expect(claimed).not.toBeNull();
    expect(claimed?.status).toBe("running");
    expect(claimed?.attempt_count).toBe(1);
    expect(chain.eq).toHaveBeenCalledWith("status", "queued");
    expect(chain.update).toHaveBeenCalledWith(expect.objectContaining({ status: "running", attempt_count: 1 }));
  });

  it("does not claim a job another worker already claimed", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_opened",
      head_sha: "abc123",
      base_sha: "def456",
    });
    const queuedRow = {
      ...job,
      status: "queued",
      attempt_count: 0,
      max_attempts: 3,
      created_at: job.requested_at,
      updated_at: job.requested_at,
    };
    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      update: vi.fn(() => chain),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: queuedRow, error: null })
        .mockResolvedValueOnce({ data: null, error: null }),
    };
    mockedCreateAdminClient.mockReturnValue({ from: vi.fn(() => chain) } as never);

    await expect(claimNextQueuedAnalysisJob("worker-2")).resolves.toBeNull();
    expect(chain.eq).toHaveBeenCalledWith("status", "queued");
  });

  it("recovers expired running jobs back to queued", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_synchronized",
      status: "running",
      head_sha: "abc123",
      base_sha: "def456",
      max_attempts: 3,
    });

    const query = {
      update: vi.fn(() => ({
        in: vi.fn(() => ({
          lt: vi.fn(() => ({
            select: vi.fn(() => ({
              data: [{ ...job, status: "queued", started_at: null, updated_at: new Date().toISOString() }],
              error: null,
            })),
          })),
        })),
      })),
    };

    mockedCreateAdminClient.mockReturnValue({ from: vi.fn(() => query) } as never);

    const recovered = await recoverExpiredRunningJobs("worker-1", { leaseTimeoutMs: 1000 });

    expect(recovered).toHaveLength(1);
    expect(recovered[0].status).toBe("queued");
  });

});
