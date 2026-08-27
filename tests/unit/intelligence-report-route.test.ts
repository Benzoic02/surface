import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/dev/intelligence-report/route";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import { buildAttentionReasoningContext, reasonAboutAttention } from "@/lib/analysis/reasoning";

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
vi.mock("@/lib/analysis/attention-engine", () => ({ buildSurfaceAttentionResult: vi.fn(), formatAttentionReport: vi.fn((result) => `report:${result.pullRequest.number}`) }));
vi.mock("@/lib/analysis/reasoning", () => ({
  buildAttentionReasoningContext: vi.fn(),
  GeminiReasoningProvider: class GeminiReasoningProvider {},
  reasonAboutAttention: vi.fn(),
}));

const mockedIntegration = vi.mocked(getAuthenticatedGitHubIntegration);
const mockedPr = vi.mocked(getPullRequest);
const mockedFiles = vi.mocked(getPullRequestFiles);
const mockedContext = vi.mocked(buildPullRequestAnalysisContext);
const mockedAttention = vi.mocked(buildSurfaceAttentionResult);
const mockedReasoningContext = vi.mocked(buildAttentionReasoningContext);
const mockedReasoning = vi.mocked(reasonAboutAttention);

const integration = { userId: "user-1", providerToken: "server-test-token" };
const pullRequest = {
  id: "pr-1",
  number: 42,
  title: "Auth hardening",
  body: "body",
  repositoryOwner: "acme",
  repositoryName: "surface",
  repositoryFullName: "acme/surface",
  author: "dev",
  state: "open",
  isDraft: false,
  createdAt: "2026-08-27T00:00:00Z",
  updatedAt: "2026-08-27T00:00:00Z",
  closedAt: null,
  url: "https://github.test/acme/surface/pull/42",
  labels: [],
  merged: false,
  baseBranch: "main",
  headBranch: "feature",
  baseSha: "base-sha",
  headSha: "head-sha",
  additions: 20,
  deletions: 5,
  changedFiles: 2,
};

const analysisContext = {
  repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
  pullRequest,
  changedFiles: [
    { path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 2, changes: 12, patch: "@@\n+auth\n", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
  ],
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
};

const assessment = {
  pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
  repository: analysisContext.repository,
  totalFiles: 1,
  totalAdditions: 10,
  totalDeletions: 2,
  overallAttentionScore: 68,
  overallPriority: "high",
  rankedFiles: [],
  attentionFiles: [],
  secondaryFiles: [],
  lowRiskFiles: [],
  scoreSignals: [],
  compression: { totalFiles: 1, attentionFiles: 1, reductionPercent: 0 },
  context: analysisContext.completeness,
  confidence: 0.9,
  changeUnits: [
    { id: "u-1", filePath: "src/auth/session.ts", startLine: 1, endLine: 20, score: 70, reviewPriority: "must_review", reasons: ["session validation"], categories: ["authentication"], rawSignals: ["auth"], signals: [], patch: "@@\n+auth\n", changeType: "auth" },
  ],
  promotedChangeUnits: [
    { id: "u-1", filePath: "src/auth/session.ts", startLine: 1, endLine: 20, score: 70, reviewPriority: "must_review", reasons: ["session validation"], categories: ["authentication"], rawSignals: ["auth"], signals: [], patch: "@@\n+auth\n", changeType: "auth" },
  ],
  compressedSurface: {
    mustReview: [],
    review: [],
    skim: [],
    ignore: [],
    totalChangeUnits: 1,
    attentionCoverage: 100,
    compressionRatio: 0,
  },
  repositoryAware: { context: { repositoryName: "acme/surface" }, blastRadius: {}, interactionGraph: { edges: [], summary: { relatedPairs: 0, highRiskClusters: 0 } }, validationEvidence: { build: { status: "unknown" }, test: { status: "unknown" }, lint: { status: "unknown" }, security: { status: "unknown" }, dependency: { status: "unknown" }, deployment: { status: "unknown" } }, confidence: 0.9 },
  interactionSignals: [],
  validationEvidence: { build: { status: "unknown" }, test: { status: "unknown" }, lint: { status: "unknown" }, security: { status: "unknown" }, dependency: { status: "unknown" }, deployment: { status: "unknown" } },
  explanations: ["auth path"],
} as never;

const reasoning = {
  executiveSummary: "The auth path is sensitive",
  attentionNarrative: "Session validation was changed in a sensitive path.",
  keyRisks: ["session validation"],
  importantRelationships: ["auth and middleware"],
  recommendedReviewOrder: [{ order: 1, filePath: "src/auth/session.ts", reason: "auth changes" }],
  confidence: "high_confidence",
  uncertainty: [],
  findings: [{
    title: "Session validation changed",
    severity: "high",
    explanation: "The auth session check is modified in a high-risk path.",
    filePath: "src/auth/session.ts",
    startLine: 1,
    endLine: 20,
    evidence: [{ type: "patch_snippet", summary: "auth check changed" }],
    recommendation: "Review the session validation semantics.",
    confidence: "high_confidence",
  }],
};

function request(body: unknown) {
  return new Request("http://localhost/api/dev/intelligence-report", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  });
}

describe("POST /api/dev/intelligence-report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedIntegration.mockResolvedValue({ ok: true, integration });
    mockedPr.mockResolvedValue(pullRequest as never);
    mockedFiles.mockResolvedValue({ files: [{ path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 2, changes: 12, patch: "@@\n+auth\n", previousFilename: null, isBinary: false }], pagination: { pagesFetched: 1, filesFetched: 1, truncated: false } });
    mockedContext.mockReturnValue(analysisContext as never);
    mockedAttention.mockReturnValue(assessment as never);
    mockedReasoningContext.mockReturnValue({ codeEvidence: [{ filePath: "src/auth/session.ts", patch: "@@\n+auth\n", changeType: "auth", startLine: 1, endLine: 20 }], promotedUnits: [], omittedFiles: [], attentionEvidence: { overallScore: 68, overallPriority: "high", confidence: 0.9, changeUnits: [] }, repositoryEvidence: [], interactionEvidence: [], validationEvidence: { build: { status: "unknown" }, test: { status: "unknown" }, lint: { status: "unknown" }, security: { status: "unknown" }, dependency: { status: "unknown" }, deployment: { status: "unknown" } }, uncertainty: [], tokenEstimate: 256, repository: { owner: "acme", name: "surface", fullName: "acme/surface" }, pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface", title: "Auth hardening" } } as never);
    mockedReasoning.mockResolvedValue(reasoning as never);
  });

  it("executes the full attention pipeline and exposes deterministic vs AI evidence distinctly", async () => {
    const response = await POST(request({ owner: "acme", repository: "surface", pullNumber: 42 }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.ok).toBe(true);
    expect(payload.request).toMatchObject({ owner: "acme", repository: "surface", pullNumber: 42 });
    expect(payload.deterministic.assessment.overallPriority).toBe("high");
    expect(payload.reasoning.result).toEqual(reasoning);
    expect(payload.pipeline).toBeDefined();
    expect(payload.pipeline.trace.some((step: { step: string }) => step.step === "deterministic_attention")).toBe(true);
    expect(payload.pipeline.trace.some((step: { step: string }) => step.step === "ai_reasoning")).toBe(true);
    expect(JSON.stringify(payload)).not.toContain("server-test-token");
  });
});
