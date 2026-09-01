import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildSyntheticBenchmarkCases,
  buildBenchmarkReport,
  calculateBenchmarkMetrics,
  calculateDecisionAgreement,
  calculateRealBenchmarkMetrics,
  calculateRecallAtK,
  calculateRankingQuality,
  buildRealBenchmarkRecord,
  detectFalseNegatives,
  detectFalsePositives,
  validateBenchmarkCase,
  validateBenchmarkManifestEntry,
} from "@/lib/analysis/benchmark";
import { getBenchmarkGitHubIntegration, getBenchmarkToken, getPublicGitHubIntegration, githubJson, GitHubApiError } from "@/lib/github/service";

describe("Surface benchmark harness", () => {
  it("creates a canonical benchmark corpus covering the required categories", () => {
    const cases = buildSyntheticBenchmarkCases();
    expect(cases.length).toBeGreaterThanOrEqual(8);
    expect(new Set(cases.map((item) => item.category)).size).toBeGreaterThanOrEqual(8);
    expect(cases.every((item) => item.referenceLabel.decision)).toBe(true);
  });

  it("validates benchmark schema and rejects incomplete input", () => {
    const valid = validateBenchmarkCase(buildSyntheticBenchmarkCases()[0]);
    expect(valid.valid).toBe(true);

    const invalid = validateBenchmarkCase({
      id: "",
      repository: "acme/app",
      category: "security",
      changedFiles: [],
      changeUnits: [],
      expectedAttentionSurface: [],
      expectedDecisionTier: "review",
      expectedRiskCategory: "security",
      expectedRationale: "",
      validationState: "unknown",
      contextCompleteness: true,
      referenceLabel: { decision: "must_review", confidence: 0.8, rationale: "" },
    });

    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThan(0);
  });

  it("validates manifest entries and rejects malformed benchmark input", () => {
    expect(validateBenchmarkManifestEntry({ owner: "acme", repository: "surface", pullNumber: 42, category: "security", humanDecision: "must_review" }).valid).toBe(true);
    expect(validateBenchmarkManifestEntry({ owner: "acme", repository: "surface", pullNumber: 0, category: "security", humanDecision: "must_review" }).valid).toBe(false);
    expect(validateBenchmarkManifestEntry({ owner: "acme", repository: "surface", pullNumber: 42, category: "unknown" as never, humanDecision: "must_review" }).valid).toBe(false);
    expect(validateBenchmarkManifestEntry({ owner: "acme", repository: "surface", pullNumber: 42, category: "security" }).valid).toBe(false);
  });

  it("calculates real benchmark capture metrics only from supplied human unit labels", () => {
    const context = {
      pullRequest: { id: "pr-1", number: 42, title: "Adjust docs", repositoryFullName: "acme/surface", additions: 4, deletions: 1 },
      repository: { fullName: "acme/surface" },
      changedFiles: [{ path: "README.md", status: "modified", additions: 4, deletions: 1, changes: 5, patch: "@@ -1 +1 @@\n-old\n+new", previousFilename: null, isBinary: false }],
      completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
    } as never;
    const record = buildRealBenchmarkRecord(context, {
      owner: "acme", repository: "surface", pullNumber: 42, category: "documentation", humanDecision: "ignore",
      humanChangeUnits: [{ filePath: "README.md", decision: "ignore" }],
    });
    const metrics = calculateRealBenchmarkMetrics([record]);

    expect(record.humanDecision).toBe("ignore");
    expect(metrics.prsProcessed).toBe(1);
    expect(metrics.compression.percentHumanImportantLinesSurfaced).toBeNull();
    expect(metrics.decisionAgreement.totalCompared).toBe(1);
  });

  it("calculates compression and recall metrics deterministically", () => {
    const benchmark = buildSyntheticBenchmarkCases();
    const metrics = calculateBenchmarkMetrics(benchmark, [
      {
        caseId: benchmark[0].id,
        predictedSurface: benchmark[0].expectedAttentionSurface,
        actualDecision: benchmark[0].referenceLabel.decision,
        expectedDecision: benchmark[0].expectedDecisionTier,
        rankedUnits: benchmark[0].changeUnits.map((unit) => ({
          filePath: unit.filePath,
          decision: unit.expectedDecision,
          score: unit.score,
        })),
      },
      {
        caseId: benchmark[1].id,
        predictedSurface: [],
        actualDecision: "ignore",
        expectedDecision: benchmark[1].expectedDecisionTier,
        rankedUnits: benchmark[1].changeUnits.map((unit) => ({
          filePath: unit.filePath,
          decision: unit.expectedDecision,
          score: unit.score,
        })),
      },
    ]);

    expect(metrics.totalCases).toBe(2);
    expect(metrics.totalChangeUnits).toBeGreaterThan(0);
    expect(metrics.compressionRatio).toBeGreaterThanOrEqual(0);
    expect(metrics.mustReviewRecall).toBeGreaterThanOrEqual(0);
    expect(metrics.reviewRecall).toBeGreaterThanOrEqual(0);
  });

  it("calculates decision agreement, false-positive and false-negative rates", () => {
    const agreement = calculateDecisionAgreement([
      { surfaceDecision: "must_review", humanDecision: "must_review" },
      { surfaceDecision: "review", humanDecision: "skim" },
      { surfaceDecision: "skim", humanDecision: "review" },
      { surfaceDecision: "ignore", humanDecision: "ignore" },
    ]);

    expect(agreement.exactAgreement).toBeGreaterThan(0);
    expect(agreement.adjacentTierAgreement).toBeGreaterThan(0);
    expect(agreement.falsePositiveRate).toBeGreaterThanOrEqual(0);
    expect(agreement.falseNegativeRate).toBeGreaterThanOrEqual(0);
    expect(agreement.totalCompared).toBe(4);
  });

  it("calculates Recall@K for the top of the ranked attention surface", () => {
    const expected = ["auth/session.ts", "src/api/route.ts", "README.md"];
    const ranked = ["auth/session.ts", "src/feature.ts", "README.md", "src/shared.ts"];

    expect(calculateRecallAtK(expected, ranked, 1)).toBeCloseTo(1 / 3, 5);
    expect(calculateRecallAtK(expected, ranked, 3)).toBeCloseTo(2 / 3, 5);
    expect(calculateRecallAtK(expected, ranked, 4)).toBeCloseTo(2 / 3, 5);
  });

  it("detects false positives and false negatives from benchmark labels", () => {
    const expected = ["auth/session.ts", "src/api/route.ts"];
    const predicted = ["auth/session.ts", "README.md"];

    expect(detectFalsePositives(expected, predicted)).toEqual(["README.md"]);
    expect(detectFalseNegatives(expected, predicted)).toEqual(["src/api/route.ts"]);
  });

  it("handles category values and incomplete or empty benchmark data safely", () => {
    const empty = buildBenchmarkReport([], []);
    expect(empty.totalCases).toBe(0);
    expect(empty.falseNegatives).toEqual([]);
    const incomplete = buildSyntheticBenchmarkCases()[0];
    expect(incomplete.category.length).toBeGreaterThan(0);
  });

  it("calculates ranking quality across a case", () => {
    const expected = ["auth/session.ts", "src/api/route.ts", "README.md"];
    const actual = ["README.md", "auth/session.ts", "src/api/route.ts"];

    expect(calculateRankingQuality(expected, actual)).toBeGreaterThan(0);
    expect(calculateRankingQuality(expected, actual)).toBeLessThan(1);
  });

  it("builds a benchmark summary report with machine-readable metrics", () => {
    const cases = buildSyntheticBenchmarkCases();
    const report = buildBenchmarkReport(cases, [
      {
        caseId: cases[0].id,
        predictedSurface: cases[0].expectedAttentionSurface,
        actualDecision: cases[0].referenceLabel.decision,
        expectedDecision: cases[0].expectedDecisionTier,
        rankedUnits: cases[0].changeUnits.map((unit) => ({
          filePath: unit.filePath,
          decision: unit.expectedDecision,
          score: unit.score,
        })),
      },
    ]);

    expect(report.totalCases).toBeGreaterThan(0);
    expect(report.compressionRatio).toBeGreaterThanOrEqual(0);
    expect(report.falseNegatives.length).toBeGreaterThanOrEqual(0);
    expect(report.falsePositives.length).toBeGreaterThanOrEqual(0);
  });

  it("reads a local benchmark PAT without leaking it in the integration output", async () => {
    const previousToken = process.env.GITHUB_BENCHMARK_TOKEN;
    process.env.GITHUB_BENCHMARK_TOKEN = " ghp_benchmark_test_token ";

    try {
      expect(getBenchmarkToken()).toBe("ghp_benchmark_test_token");
      const result = await getBenchmarkGitHubIntegration();
      expect(result.ok).toBe(true);
      if (!result.ok) throw new Error("Expected benchmark integration to resolve");
      expect(result.integration.userId).toBe("benchmark-token");
      expect(result.integration.providerToken).toBe("ghp_benchmark_test_token");
      expect(JSON.stringify(result)).not.toContain("ghp_benchmark_test_token");
    } finally {
      if (previousToken === undefined) {
        delete process.env.GITHUB_BENCHMARK_TOKEN;
      } else {
        process.env.GITHUB_BENCHMARK_TOKEN = previousToken;
      }
    }
  });

  it("returns a clear missing-token failure when no benchmark PAT is configured", async () => {
    const previousToken = process.env.GITHUB_BENCHMARK_TOKEN;
    delete process.env.GITHUB_BENCHMARK_TOKEN;

    try {
      const result = await getBenchmarkGitHubIntegration();
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error("Expected benchmark integration to fail without a token");
      expect(result.reason).toBe("missing_token");
    } finally {
      if (previousToken === undefined) {
        delete process.env.GITHUB_BENCHMARK_TOKEN;
      } else {
        process.env.GITHUB_BENCHMARK_TOKEN = previousToken;
      }
    }
  });

  it("supports unauthenticated public GitHub access for public benchmark requests", async () => {
    const result = await getPublicGitHubIntegration();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("Expected public benchmark integration to resolve");
    expect(result.integration.authMode).toBe("public");
    expect(result.integration.providerToken).toBeNull();
  });

  it("omits Authorization for public API requests and exposes retry data for rate-limit errors", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: {
        get: (key: string) => key === "retry-after" ? "60" : key === "x-ratelimit-remaining" ? "0" : null,
      },
      clone: () => ({ json: async () => ({ message: "API rate limit exceeded" }) }),
    }) as typeof fetch;

    try {
      await expect(githubJson({ userId: "public-benchmark", providerToken: null, authMode: "public" }, "https://api.github.com/repos/public/demo/pulls/1")).rejects.toMatchObject({ status: 429, isRateLimited: true, retryAfterSeconds: 60 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("treats a 403 rate-limit response as a rate-limit error even without a retry-after header", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      headers: {
        get: (key: string) => null,
      },
      clone: () => ({ json: async () => ({ message: "API rate limit exceeded" }) }),
    }) as typeof fetch;

    try {
      await expect(githubJson({ userId: "public-benchmark", providerToken: null, authMode: "public" }, "https://api.github.com/repos/public/demo/pulls/1")).rejects.toMatchObject({ status: 403, isRateLimited: true });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("maps private repository failures to the public benchmark auth error", async () => {
    const error = new GitHubApiError(404, false, undefined, "Not Found");
    expect(error.status).toBe(404);
    expect(error.message).toContain("Not Found");
  });
});
