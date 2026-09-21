import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analysis/route";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { analyzeManualPullRequest } from "@/lib/analysis/manual";

vi.mock("@/lib/github/service", () => ({ getAuthenticatedGitHubIntegration: vi.fn() }));
vi.mock("@/lib/analysis/manual", () => ({ analyzeManualPullRequest: vi.fn() }));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedManualAnalysis = vi.mocked(analyzeManualPullRequest);
const integration = { userId: "user-1", providerToken: "server-test-token" };

function request(body: unknown) {
  return new Request("http://localhost/api/analysis", { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
}

describe("POST /api/analysis", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedIntegration.mockResolvedValue({ ok: true, integration });
  });

  it("rejects unauthenticated requests with a safe diagnostic", async () => {
    mockedIntegration.mockResolvedValue({ ok: false, reason: "unauthenticated" });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ ok: false, category: "GITHUB_AUTHENTICATION_FAILED", stage: "github.context", traceId: expect.stringContaining("surface-analysis-") });
  });

  it("rejects invalid PR identification before authentication", async () => {
    const response = await POST(request({ owner: "benzoic/sneaky", repository: "surface", number: 0 }));
    expect(response.status).toBe(400);
    expect(mockedIntegration).not.toHaveBeenCalled();
  });

  it("returns the canonical persisted analysis", async () => {
    const analysis = { status: "completed", findings: [], context: { complete: true } } as never;
    mockedManualAnalysis.mockResolvedValue({ ok: true, analysis, traceId: "surface-analysis-test" } as never);
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload).toEqual({ ok: true, analysis, traceId: "surface-analysis-test" });
    expect(mockedManualAnalysis).toHaveBeenCalledWith(expect.objectContaining({ owner: "benzoic", repository: "surface", number: 42, userId: "user-1" }));
    expect(JSON.stringify(payload)).not.toContain("server-test-token");
  });

  it("returns typed stage failures without exposing internals", async () => {
    mockedManualAnalysis.mockResolvedValue({ ok: false, category: "PERSISTENCE_FAILED", message: "Analysis persistence failed.", traceId: "surface-analysis-test", stage: "analysis.persistence" });
    const response = await POST(request({ owner: "benzoic", repository: "surface", number: 42 }));
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false, category: "PERSISTENCE_FAILED", message: "Analysis persistence failed.", traceId: "surface-analysis-test", stage: "analysis.persistence" });
  });
});
