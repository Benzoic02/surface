import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimNextQueuedAnalysisJob, recoverExpiredRunningJobs } from "@/lib/analysis/worker";
import { createAnalysisJob as createPersistedAnalysisJob } from "@/lib/analysis/analysis-jobs-repository";
import { createAnalysisJob } from "@/lib/analysis/jobs";
import { createClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const mockedCreateClient = vi.mocked(createClient);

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

    const updateChain = {
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn().mockResolvedValue({ data: updateResult, error: null }),
          })),
        })),
      })),
    };

    const chain = {
      select: vi.fn(() => chain),
      eq: vi.fn(() => chain),
      in: vi.fn(() => chain),
      order: vi.fn(() => chain),
      limit: vi.fn(() => chain),
      lt: vi.fn(() => chain),
      update: vi.fn(() => updateChain),
      maybeSingle: vi.fn().mockResolvedValue({ data: queuedRow, error: null }),
      single: vi.fn().mockResolvedValue({ data: updateResult, error: null }),
    };

    const supabase = {
      from: vi.fn(() => chain),
    };

    mockedCreateClient.mockResolvedValue(supabase as never);

    const claimed = await claimNextQueuedAnalysisJob("worker-1");

    expect(claimed).not.toBeNull();
    expect(claimed?.status).toBe("running");
    expect(claimed?.attempt_count).toBe(1);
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

    mockedCreateClient.mockResolvedValue({ from: vi.fn(() => query) } as never);

    const recovered = await recoverExpiredRunningJobs("worker-1", { leaseTimeoutMs: 1000 });

    expect(recovered).toHaveLength(1);
    expect(recovered[0].status).toBe("queued");
  });
});
