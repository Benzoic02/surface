import { beforeEach, describe, expect, it, vi } from "vitest";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import { buildReviewDecision } from "@/lib/analysis/review-decision";
import { reasonAboutAttention } from "@/lib/analysis/reasoning";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { analyzePullRequest } from "@/lib/analysis/service";
import { saveAnalysisResult } from "@/lib/analysis/repository";

vi.mock("@/lib/pull-requests/service", () => ({ getPullRequest: vi.fn(), getPullRequestFiles: vi.fn() }));
vi.mock("@/lib/pull-requests/context", () => ({ buildPullRequestAnalysisContext: vi.fn() }));
vi.mock("@/lib/analysis/service", () => ({ analyzePullRequest: vi.fn() }));
vi.mock("@/lib/analysis/repository", () => ({ saveAnalysisResult: vi.fn() }));
vi.mock("@/lib/analysis/attention-engine", () => ({ buildSurfaceAttentionResult: vi.fn() }));
vi.mock("@/lib/analysis/review-decision", () => ({ buildReviewDecision: vi.fn() }));
vi.mock("@/lib/analysis/reasoning", () => ({
  reasonAboutAttention: vi.fn(),
  GeminiReasoningProvider: class GeminiReasoningProvider {
    name = "gemini";
    async reason() {
      return {
        executiveSummary: "Auth guard changed.",
        attentionNarrative: "Session validation changed.",
        keyRisks: ["authentication"],
        importantRelationships: [],
        recommendedReviewOrder: [{ order: 1, filePath: "src/auth/session.ts", reason: "auth gate" }],
        confidence: "high_confidence",
        uncertainty: [],
        findings: [],
      };
    }
  },
}));

const mockedPullRequest = vi.mocked(getPullRequest);
const mockedFiles = vi.mocked(getPullRequestFiles);
const mockedContext = vi.mocked(buildPullRequestAnalysisContext);
const mockedAnalyze = vi.mocked(analyzePullRequest);
const mockedSave = vi.mocked(saveAnalysisResult);
const mockedAssessmentBuilder = vi.mocked(buildSurfaceAttentionResult);
const mockedReviewDecision = vi.mocked(buildReviewDecision);
const mockedReasoning = vi.mocked(reasonAboutAttention);

const integration = { userId: "user-1", providerToken: "secret-token" };

const pullRequest = {
  id: "pr-1",
  number: 42,
  title: "Protect auth session",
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
  headBranch: "feature/auth",
  baseSha: "base-sha",
  headSha: "head-sha",
  additions: 18,
  deletions: 4,
  changedFiles: 2,
};

const context = {
  repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
  pullRequest,
  changedFiles: [
    { path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 2, changes: 12, patch: "@@\n+auth\n", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
    { path: "README.md", status: "modified", additions: 8, deletions: 2, changes: 10, patch: "@@\n+docs\n", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
  ],
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
};

const assessment = {
  pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
  repository: context.repository,
  totalFiles: 2,
  overallAttentionScore: 88,
  overallPriority: "high",
  confidence: 0.9,
  changeUnits: [{ id: "u-1", filePath: "src/auth/session.ts", startLine: 1, endLine: 12, score: 82, reviewPriority: "must_review", reasons: ["auth guard changed"], categories: ["authentication"], rawSignals: ["auth"], signals: [], patch: "@@\n+auth\n", changeType: "auth" }],
  promotedChangeUnits: [{ id: "u-1", filePath: "src/auth/session.ts", startLine: 1, endLine: 12, score: 82, reviewPriority: "must_review", reasons: ["auth guard changed"], categories: ["authentication"], rawSignals: ["auth"], signals: [], patch: "@@\n+auth\n", changeType: "auth" }],
  evidence: {
    evidence: [],
    evidenceByUnit: {},
    riskFactors: ["authentication"],
    mitigatingFactors: ["passing_validation"],
    validationState: { status: "passed" },
    uncertainty: [],
    confidence: 0.9,
    aggregate: { total: 0, direct: 0, heuristic: 0, increases: 0, decreases: 0 },
  },
  validationEvidence: { build: { status: "passed" }, test: { status: "passed" }, lint: { status: "passed" }, security: { status: "passed" }, dependency: { status: "unknown" }, deployment: { status: "unknown" } },
  interactionSignals: [],
  compressedSurface: {
    mustReview: [],
    review: [],
    skim: [],
    ignore: [],
    totalChangeUnits: 1,
    attentionCoverage: 100,
    compressionRatio: 0,
  },
  rankedFiles: [],
  attentionFiles: [],
  secondaryFiles: [],
  lowRiskFiles: [],
  scoreSignals: [],
  compression: { totalFiles: 2, attentionFiles: 1, reductionPercent: 50 },
  context: context.completeness,
  repositoryAware: { context: { repositoryName: "acme/surface" }, blastRadius: {}, interactionGraph: { edges: [], summary: { relatedPairs: 0, highRiskClusters: 0 } }, validationEvidence: { build: { status: "passed" }, test: { status: "passed" }, lint: { status: "passed" }, security: { status: "passed" }, dependency: { status: "unknown" }, deployment: { status: "unknown" } }, confidence: 0.9 },
  explanations: ["auth guard changed"],
  overallScore: 88,
  priority: "high",
  reviewDecision: "must_review",
  promotedChanges: [{ id: "u-1", filePath: "src/auth/session.ts" }],
  riskFactors: ["authentication"],
  mitigatingFactors: ["passing_validation"],
  repoAwareSignals: [],
  dependencySignals: [],
  blastRadius: {},
  validationState: "passed",
  uncertainty: [],
  reasoning: "The auth guard changed and should be reviewed.",
  findings: [{ severity: "high", category: "security", title: "Auth change", explanation: "The auth guard changed.", filePath: "src/auth/session.ts", startLine: 1, endLine: 12, evidence: "Guard changed.", suggestedFix: "Review auth flow.", confidence: 0.92 }],
  summary: "Increased attention on auth session validation.",
} as never;

describe("canonical intelligence pipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedPullRequest.mockResolvedValue(pullRequest as never);
    mockedFiles.mockResolvedValue({ files: context.changedFiles, pagination: { pagesFetched: 1, filesFetched: 2, truncated: false } } as never);
    mockedContext.mockReturnValue(context as never);
    mockedAnalyze.mockResolvedValue({ ok: true, analysis: { pullRequest: { id: "pr-1" }, repository: context.repository, provider: "legacy", model: "legacy", analyzedAt: "2026-08-27T00:00:00Z", status: "completed", context: context.completeness, summary: "legacy", findings: [] } } as never);
    mockedSave.mockResolvedValue({ ok: true, repositoryId: "repo-db-id", pullRequestId: "pr-db-id", analysisId: "analysis-id" } as never);
    mockedAssessmentBuilder.mockReturnValue(assessment as never);
    mockedReviewDecision.mockReturnValue({ prDecision: { overallDecision: "must_review", overallScore: 88, confidence: 0.9, mustReviewCount: 1, reviewCount: 0, skimCount: 0, ignoreCount: 0, topAttentionItems: [], compressedSummary: "", dominantRiskFactors: ["authentication"], dominantMitigatingFactors: ["passing_validation"], uncertainty: [], validationState: "passed" }, unitDecisions: [], rankedDecisions: [] } as never);
    mockedReasoning.mockResolvedValue({ executiveSummary: "Auth guard changed.", attentionNarrative: "Session validation changed.", keyRisks: ["authentication"], importantRelationships: [], recommendedReviewOrder: [{ order: 1, filePath: "src/auth/session.ts", reason: "auth gate" }], confidence: "high_confidence", uncertainty: [], findings: [] } as never);
  });

  it("uses the canonical deterministic assessment contract for production analysis", async () => {
    const result = await analyzePullRequestIntelligence(integration as never, {
      userId: "user-1",
      repositoryOwner: "acme",
      repositoryName: "surface",
      pullRequestNumber: 42,
      triggerType: "manual",
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected successful analysis result")
    }

    expect(result.analysis).toMatchObject({
      overallScore: 88,
      priority: "high",
      reviewDecision: "must_review",
      confidence: 0.9,
    });
    expect(result.analysis.reasoning).toEqual(expect.objectContaining({ confidence: "high_confidence" }));
    expect(result.job).toMatchObject({ repository_id: "repo-db-id", pull_request_id: "pr-db-id" });
    expect(result.analysis.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ filePath: "src/auth/session.ts" }),
    ]));
    expect(mockedAssessmentBuilder).toHaveBeenCalledWith(context);
  });
});
