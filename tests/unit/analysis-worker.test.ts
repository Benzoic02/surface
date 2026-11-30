import { beforeEach, describe, expect, it, vi } from "vitest";

import { claimNextQueuedAnalysisJob, executeAnalysisJob, recoverExpiredRunningJobs } from "@/lib/analysis/worker";
import { createAnalysisJob } from "@/lib/analysis/jobs";
import { createAdminClient } from "@/lib/supabase/server";
import * as analysisJobsRepository from "@/lib/analysis/analysis-jobs-repository";
import * as githubInstallations from "@/lib/github/installations";

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: vi.fn(),
}));
vi.mock("@/lib/billing/entitlements", () => ({
  getBillingSnapshot: vi.fn().mockResolvedValue({ plan: "free" }),
}));
vi.mock("@/lib/billing/plans", () => ({
  getPlanDefinition: vi.fn().mockReturnValue({ repositoryLimit: null }),
}));
vi.mock("@/lib/github/installations", () => ({
  createGitHubAppInstallationAccessToken: vi.fn().mockResolvedValue({ token: "installation-token" }),
}));
vi.mock("@/lib/pull-requests/context", () => ({
  getPullRequestAnalysisContext: vi.fn().mockResolvedValue({}),
}));
vi.mock("@/lib/analysis/pipeline", () => ({
  analyzePullRequestIntelligence: vi.fn().mockResolvedValue({ ok: true, persisted: { ok: true, analysisId: "analysis-run-1" } }),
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

  it("cancels a queued analysis when repository access was suspended", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-1",
      pull_request_id: "pr-1",
      trigger_type: "pr_opened",
      status: "running",
      head_sha: "abc123",
    });
    const makeQuery = (data: unknown) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
      };
      return query;
    };
    mockedCreateAdminClient.mockReturnValue({
      from: vi.fn((table: string) => table === "pull_requests"
        ? makeQuery({ number: 7, repository_id: "repo-1" })
        : makeQuery({
          owner: "acme",
          name: "api",
          github_repository_id: 99,
          is_active: false,
          github_access_status: "inactive",
          github_verified_at: null,
        })),
    } as never);
    const updateJob = vi.spyOn(analysisJobsRepository, "updateAnalysisJob")
      .mockResolvedValue({ ...job, status: "cancelled" });
    const createToken = vi.spyOn(githubInstallations, "createGitHubAppInstallationAccessToken");

    const result = await executeAnalysisJob(job);

    expect(result).toMatchObject({ ok: false, reason: "REPOSITORY_INACTIVE", job: { status: "cancelled" } });
    expect(updateJob).toHaveBeenCalledWith(expect.objectContaining({
      updates: expect.objectContaining({ status: "cancelled", error_code: "REPOSITORY_INACTIVE" }),
    }));
    expect(createToken).not.toHaveBeenCalled();
  });

  it("uses the canonical GitHub repository ID for installation lookup and worker access", async () => {
    const job = createAnalysisJob({
      user_id: "user-1",
      repository_id: "repo-db-1",
      pull_request_id: "pr-db-1",
      trigger_type: "pr_opened",
      status: "running",
      head_sha: "head-sha",
      max_attempts: 3,
    });
    const canonicalRepository = {
      owner: "octocat",
      name: "surface",
      github_repository_id: 123,
      is_active: true,
      github_access_status: "connected",
      github_verified_at: "2026-08-26T00:00:00Z",
    };
    const queries: Record<string, Array<{ eq: ReturnType<typeof vi.fn> }>> = {};
    let repositoryQueryCount = 0;
    const makeQuery = (table: string) => {
      let selectedColumns = "";
      const query = {
        select: vi.fn((columns: string) => {
          selectedColumns = columns;
          if (table === "repositories") repositoryQueryCount += 1;
          return query;
        }),
        eq: vi.fn(() => query),
        not: vi.fn(() => query),
        in: vi.fn(() => query),
        maybeSingle: vi.fn(async () => {
          if (table === "pull_requests") return { data: { number: 7, repository_id: "repo-db-1" }, error: null };
          if (table === "repositories" && selectedColumns.startsWith("owner")) return { data: canonicalRepository, error: null };
          if (table === "repositories" && selectedColumns === "id") return { data: { id: "repo-db-1" }, error: null };
          if (table === "github_installation_repositories") return { data: { github_installation_id: 42 }, error: null };
          return { data: null, error: null };
        }),
        then(resolve: (result: { data: unknown[]; error: null }) => unknown) {
          const data = table === "repositories"
            ? [{ github_repository_id: 123 }]
            : [{ github_installation_id: 42, github_account_login: "octocat", permissions: { pull_requests: "read" } }];
          return Promise.resolve({ data, error: null }).then(resolve);
        },
      };
      queries[table] = queries[table] ?? [];
      queries[table].push(query);
      return query;
    };
    mockedCreateAdminClient.mockReturnValue({ from: vi.fn((table: string) => makeQuery(table)) } as never);
    vi.spyOn(analysisJobsRepository, "updateAnalysisJob").mockResolvedValue({ ...job, status: "completed" });

    const result = await executeAnalysisJob(job);

    expect(result).toMatchObject({ ok: true, job: { status: "completed" } });
    expect(queries.github_installation_repositories?.[0].eq).toHaveBeenCalledWith("github_repository_id", 123);
    expect(githubInstallations.createGitHubAppInstallationAccessToken).toHaveBeenCalledWith(42, [123]);
    expect(repositoryQueryCount).toBe(3);
  });

});
