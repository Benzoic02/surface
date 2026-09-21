import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/repositories/sync-analyze/route";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { analyzeManualPullRequest } from "@/lib/analysis/manual";

vi.mock("@/lib/github/service", () => ({ getAuthenticatedGitHubIntegration: vi.fn() }));
vi.mock("@/lib/analysis/manual", () => ({ analyzeManualPullRequest: vi.fn() }));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedManualAnalysis = vi.mocked(analyzeManualPullRequest);

function request() {
  return new Request("http://localhost/api/repositories/sync-analyze", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ owner: "Benzoic02", repository: "Surface", number: 17 }),
  });
}

describe("POST /api/repositories/sync-analyze compatibility delegate", () => {
  it("uses the same direct manual-analysis handler for a closed production PR", async () => {
    mockedIntegration.mockResolvedValue({ ok: true, integration: { userId: "user-1", providerToken: "installation-token" } });
    mockedManualAnalysis.mockResolvedValue({ ok: true, analysis: { context: { complete: true }, findings: [] } as never, traceId: "surface-analysis-test" });

    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, traceId: "surface-analysis-test" });
    expect(mockedManualAnalysis).toHaveBeenCalledWith(expect.objectContaining({ owner: "Benzoic02", repository: "Surface", number: 17 }));
  });
});
