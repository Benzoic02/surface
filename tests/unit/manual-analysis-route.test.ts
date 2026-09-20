import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/repositories/sync-analyze/route";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { createGitHubAppInstallationAccessToken, getGitHubAppInstallationRepositories } from "@/lib/github/installations";
import { syncAndQueuePullRequest } from "@/lib/github/webhooks";
import { claimAnalysisJob, executeAnalysisJob } from "@/lib/analysis/worker";

vi.mock("@/lib/supabase/server", () => ({ createAdminClient: vi.fn(), createClient: vi.fn() }));
vi.mock("@/lib/github/installations", () => ({ createGitHubAppInstallationAccessToken: vi.fn(), getGitHubAppInstallationRepositories: vi.fn() }));
vi.mock("@/lib/github/webhooks", () => ({ syncAndQueuePullRequest: vi.fn() }));
vi.mock("@/lib/analysis/worker", () => ({ claimAnalysisJob: vi.fn(), executeAnalysisJob: vi.fn() }));

const mockedCreateClient = vi.mocked(createClient);
const mockedCreateAdminClient = vi.mocked(createAdminClient);
const mockedToken = vi.mocked(createGitHubAppInstallationAccessToken);
const mockedRepositories = vi.mocked(getGitHubAppInstallationRepositories);
const mockedIngest = vi.mocked(syncAndQueuePullRequest);
const mockedClaim = vi.mocked(claimAnalysisJob);
const mockedExecute = vi.mocked(executeAnalysisJob);

function request() {
  return new Request("http://localhost/api/repositories/sync-analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ owner: "Benzoic02", repository: "Surface", number: 14 }),
  });
}

function configureAuthenticated() {
  mockedCreateClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }) } } as never);
  const chain = { select: vi.fn(() => chain), eq: vi.fn(() => chain), then: undefined };
  mockedCreateAdminClient.mockReturnValue({ from: vi.fn(() => ({
    select: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => Promise.resolve({ data: [{ github_installation_id: 42 }], error: null })),
      })),
    })),
  })) } as never);
  mockedToken.mockResolvedValue({ token: "installation-token", expires_at: "2099-01-01T00:00:00Z" });
  mockedRepositories.mockResolvedValue({ repositories: [{ full_name: "Benzoic02/Surface" }] } as never);
  void chain;
}

describe("POST /api/repositories/sync-analyze", () => {
  beforeEach(() => vi.clearAllMocks());

  it("requires an authenticated Surface user", async () => {
    mockedCreateClient.mockResolvedValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) } } as never);
    const response = await POST(request());
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "AUTHENTICATION_REQUIRED", traceId: expect.stringContaining("surface-analysis-") });
  });

  it("rejects a PR outside the user's GitHub App installation", async () => {
    configureAuthenticated();
    mockedRepositories.mockResolvedValue({ repositories: [] } as never);
    const response = await POST(request());
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "GITHUB_PERMISSION_DENIED", traceId: expect.any(String) });
  });

  it("passes one trace through ingestion, claim, and canonical worker execution", async () => {
    configureAuthenticated();
    mockedIngest.mockResolvedValue({ jobId: "job-1" } as never);
    mockedClaim.mockResolvedValue({ id: "job-1", status: "running" } as never);
    mockedExecute.mockResolvedValue({ ok: true, job: { id: "job-1", status: "completed" } } as never);

    const response = await POST(request());
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ status: "complete", jobId: "job-1", traceId: expect.any(String) });
    expect(mockedClaim).toHaveBeenCalledWith("job-1", "user-1");
    expect(mockedExecute).toHaveBeenCalledWith(expect.objectContaining({ id: "job-1" }), { traceId: payload.traceId });
  });

  it("returns a safe traced failure when worker execution fails", async () => {
    configureAuthenticated();
    mockedIngest.mockResolvedValue({ jobId: "job-1" } as never);
    mockedClaim.mockResolvedValue({ id: "job-1", status: "running" } as never);
    mockedExecute.mockResolvedValue({ ok: false, job: { id: "job-1", status: "failed" }, reason: "PERSISTENCE_FAILED: secret-value" } as never);

    const response = await POST(request());
    const payload = await response.json();
    expect(response.status).toBe(502);
    expect(payload).toMatchObject({ status: "failed", traceId: expect.any(String) });
    expect(JSON.stringify(payload)).not.toContain("secret-value");
  });
});