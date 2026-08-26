import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analysis/route";
import { getAuthenticatedGitHubIntegration, GitHubApiError } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequest } from "@/lib/analysis/service";
import { saveAnalysisResult } from "@/lib/analysis/repository";

vi.mock("@/lib/github/service", () => ({
  getAuthenticatedGitHubIntegration: vi.fn(),
  GitHubApiError: class GitHubApiError extends Error {
    constructor(public readonly status: number, public readonly isRateLimited: boolean) {
      super(`GitHub request failed with ${status}`);
    }
  },
}));
vi.mock("@/lib/pull-requests/service", () => ({ getPullRequest: vi.fn(), getPullRequestFiles: vi.fn() }));
vi.mock("@/lib/pull-requests/context", () => ({ buildPullRequestAnalysisContext: vi.fn() }));
vi.mock("@/lib/analysis/service", () => ({ analyzePullRequest: vi.fn() }));
vi.mock("@/lib/analysis/repository", () => ({ saveAnalysisResult: vi.fn() }));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedPr = vi.mocked(getPullRequest);
const mockedFiles = vi.mocked(getPullRequestFiles);
const mockedContext = vi.mocked(buildPullRequestAnalysisContext);
const mockedAnalyze = vi.mocked(analyzePullRequest);
const mockedSaveAnalysis = vi.mocked(saveAnalysisResult);
const integration = { userId: "user-1", providerToken: "server-test-token" };
const pullRequest = { id: "pr-1" } as never;
const files = { files: [], pagination: { pagesFetched: 1, filesFetched: 0, truncated: false } };
const context = { completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 } } as never;

function request(body: unknown) {
  return new Request("http://localhost/api/analysis", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
}

describe("POST /api/analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedIntegration.mockResolvedValue({ ok: true, integration });
    mockedPr.mockResolvedValue(pullRequest);
    mockedFiles.mockResolvedValue(files);
    mockedContext.mockReturnValue(context);
    mockedSaveAnalysis.mockResolvedValue({ ok: true, pullRequestId: "pr-id", analysisId: "analysis-id" });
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

  it("maps GitHub PR lookup failures", async () => {
    mockedPr.mockRejectedValue(new GitHubApiError(404, false));
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "pull_request_not_found" });
  });

  it("maps PR context failures safely", async () => {
    mockedFiles.mockRejectedValue(new GitHubApiError(403, false));
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "github_request_failed" });
  });

  it("rejects incomplete context and does not invoke the AI service", async () => {
    mockedContext.mockReturnValue({ completeness: { complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 2 } } as never);
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: "incomplete_context", context: { complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 2 } });
    expect(mockedAnalyze).not.toHaveBeenCalled();
  });

  it("maps AI provider failures", async () => {
    mockedAnalyze.mockResolvedValue({ ok: false, error: { code: "provider_unavailable", message: "provider unavailable" } });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "provider_unavailable", message: "provider unavailable" });
  });

  it("maps malformed analysis results as a safe AI failure", async () => {
    mockedAnalyze.mockResolvedValue({ ok: false, error: { code: "malformed_output", message: "invalid analysis" } });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "malformed_output", message: "invalid analysis" });
  });

  it("returns a successful validated analysis and no provider token", async () => {
    const analysis = { pullRequest: { id: "pr-1" }, findings: [], provider: "google-gemini" };
    mockedAnalyze.mockResolvedValue({ ok: true, analysis } as never);
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toEqual(analysis);
    expect(JSON.stringify(payload)).not.toContain("server-test-token");
    expect(mockedAnalyze).toHaveBeenCalledWith(context);
  });

  it("does not return raw credentials for unexpected failures", async () => {
    mockedPr.mockRejectedValue(new Error("provider token server-test-token"));
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("server-test-token");
  });
});