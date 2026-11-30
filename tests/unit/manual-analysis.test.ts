import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyzeManualPullRequest } from "@/lib/analysis/manual";
import { getPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";

vi.mock("@/lib/pull-requests/context", () => ({ getPullRequestAnalysisContext: vi.fn() }));
vi.mock("@/lib/analysis/pipeline", () => ({ analyzePullRequestIntelligence: vi.fn() }));

const mockedContext = vi.mocked(getPullRequestAnalysisContext);
const mockedPipeline = vi.mocked(analyzePullRequestIntelligence);
const integration = { userId: "user-1", providerToken: "installation-token" };
const context = {
  repository: { owner: "Benzoic02", name: "Surface", fullName: "Benzoic02/Surface" },
  pullRequest: { id: "17", number: 17, repositoryOwner: "Benzoic02", repositoryName: "Surface", headSha: "head-17", changedFiles: 1 },
  changedFiles: [{ path: "app/page.tsx", patch: "@@ -1 +1 @@\n-old\n+new", additions: 1, deletions: 1, changes: 2, status: "modified", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false }],
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
} as never;

describe("analyzeManualPullRequest", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedContext.mockResolvedValue(context);
    mockedPipeline.mockResolvedValue({ ok: true, analysis: { status: "completed" } as never, persisted: { ok: true, analysisId: "run-1", pullRequestId: "pr-1", repositoryId: "repo-1" }, job: {} as never });
  });

  it("passes the exact normalized context to the canonical pipeline", async () => {
    const result = await analyzeManualPullRequest({ integration, userId: "user-1", owner: "Benzoic02", repository: "Surface", number: 17, traceId: "surface-analysis-test" });
    expect(result).toMatchObject({ ok: true, traceId: "surface-analysis-test" });
    expect(mockedPipeline).toHaveBeenCalledWith(integration, expect.objectContaining({ context, useAdminDatabase: true, traceId: "surface-analysis-test" }));
  });

  it("rejects incomplete context before intelligence execution", async () => {
    mockedContext.mockResolvedValue({ ...(context as object), completeness: { complete: false, filesTruncated: true, patchesTruncated: false, filesOmitted: 0 } } as never);
    const result = await analyzeManualPullRequest({ integration, userId: "user-1", owner: "Benzoic02", repository: "Surface", number: 17 });
    expect(result).toMatchObject({ ok: false, category: "ANALYSIS_CONTEXT_INVALID", stage: "analysis.context" });
    expect(mockedPipeline).not.toHaveBeenCalled();
  });

  it("preserves a persistence failure as a typed failure", async () => {
    mockedPipeline.mockResolvedValue({ ok: false, error: "analysis_persistence_failed", status: 502, message: "database unavailable" });
    const result = await analyzeManualPullRequest({ integration, userId: "user-1", owner: "Benzoic02", repository: "Surface", number: 17 });
    expect(result).toMatchObject({ ok: false, category: "PERSISTENCE_FAILED", stage: "analysis.persistence" });
    expect(JSON.stringify(result)).not.toContain("installation-token");
  });
});
