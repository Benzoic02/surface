import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analysis/route";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";

vi.mock("@/lib/github/service", () => ({
  getAuthenticatedGitHubIntegration: vi.fn(),
  GitHubApiError: class GitHubApiError extends Error {
    constructor(public readonly status: number, public readonly isRateLimited: boolean) {
      super(`GitHub request failed with ${status}`);
    }
  },
}));
vi.mock("@/lib/analysis/pipeline", () => ({ analyzePullRequestIntelligence: vi.fn() }));
vi.mock("@/lib/billing/entitlements", () => ({ claimMonitoredPullRequest: vi.fn().mockResolvedValue({ ok: true, reason: null }) }));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedPipeline = vi.mocked(analyzePullRequestIntelligence);
const integration = { userId: "user-1", providerToken: "server-test-token" };

function request(body: unknown) {
  return new Request("http://localhost/api/analysis", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
}

describe("POST /api/analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedIntegration.mockResolvedValue({ ok: true, integration });
  });

  it("rejects unauthenticated requests", async () => {
    mockedIntegration.mockResolvedValue({ ok: false, reason: "unauthenticated" });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthenticated" });
  });

  it("rejects users without a GitHub integration", async () => {
    mockedIntegration.mockResolvedValue({ ok: false, reason: "no_token" });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "github_integration_unavailable" });
  });

  it("rejects invalid PR identification and never calls GitHub", async () => {
    const response = await POST(request({ owner: "benzoic/sneaky", repository: "surface", number: 0, token: "bad" }));
    expect(response.status).toBe(400);
    expect(mockedIntegration).not.toHaveBeenCalled();
  });

  it("maps canonical pipeline failures to the API contract", async () => {
    mockedPipeline.mockResolvedValue({ ok: false, error: "github_request_failed", status: 404 });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "github_request_failed" });
  });

  it("rejects incomplete context and does not run the canonical pipeline", async () => {
    mockedPipeline.mockResolvedValue({ ok: false, error: "incomplete_context", status: 422, context: { complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 2 } });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "incomplete_context", context: { complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 2 } });
    expect(mockedPipeline).toHaveBeenCalledWith(integration, expect.objectContaining({ repositoryOwner: "benzoic", repositoryName: "surface", pullRequestNumber: 42 }));
  });

  it("returns a successful canonical analysis result without exposing provider tokens", async () => {
    const analysis = {
      pullRequest: { id: "pr-1", number: 42, repositoryFullName: "benzoic/surface" },
      repository: { owner: "benzoic", name: "surface", fullName: "benzoic/surface" },
      provider: "surface-deterministic",
      model: "surface-attention-v1",
      analyzedAt: "2026-09-03T00:00:00Z",
      status: "completed",
      summary: "surface result",
      findings: [],
      overallScore: 74,
      priority: "high",
      reviewDecision: "review",
      reasoning: { executiveSummary: "review surface" },
    };

    mockedPipeline.mockResolvedValue({ ok: true, job: { id: "job-1" }, analysis, persisted: { ok: true, pullRequestId: "pr-id", analysisId: "analysis-id" } } as never);
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toEqual(analysis);
    expect(JSON.stringify(payload)).not.toContain("server-test-token");
    expect(mockedPipeline).toHaveBeenCalledWith(integration, expect.objectContaining({ repositoryOwner: "benzoic", repositoryName: "surface", pullRequestNumber: 42 }));
  });

  it("does not return raw credentials for unexpected failures", async () => {
    mockedPipeline.mockRejectedValue(new Error("provider token server-test-token"));
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("server-test-token");
  });
});