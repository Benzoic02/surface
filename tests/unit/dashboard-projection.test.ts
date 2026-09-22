import { describe, expect, it } from "vitest";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { SurfacePullRequest } from "@/lib/github/types";
import { buildDashboardAnalysisEntries, buildDashboardProjection } from "@/lib/dashboard/projection";

const pullRequest = (number: number, state: "open" | "closed" = "open"): SurfacePullRequest => ({
  id: `pr-${number}`,
  number,
  title: `Pull request ${number}`,
  repositoryOwner: "acme",
  repositoryName: "surface",
  repositoryFullName: "acme/surface",
  author: "developer",
  state,
  isDraft: false,
  createdAt: "2026-08-01T00:00:00Z",
  updatedAt: "2026-08-02T00:00:00Z",
  closedAt: null,
  url: `https://github.com/acme/surface/pull/${number}`,
  labels: [],
});

const analysis = (number: number, analyzedAt: string, findings: SurfaceAnalysisResult["findings"] = []): SurfaceAnalysisResult => ({
  pullRequest: { id: `pr-${number}`, number, repositoryFullName: "acme/surface" },
  repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
  provider: "google-gemini",
  model: "gemini-2.5-flash",
  analyzedAt,
  status: "completed",
  context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
  summary: "summary",
  findings,
  metrics: { totalChangedLines: 20, linesToReview: 8, estimatedReviewTimeSavedMinutes: 2 },
});

describe("dashboard analysis projection", () => {
  it("counts only successful analyses and does not invent attention for other PRs", () => {
    const entries = buildDashboardAnalysisEntries(
      [pullRequest(1), pullRequest(2), pullRequest(3), pullRequest(4)],
      { "acme/surface#1": analysis(1, "2026-08-04T00:00:00Z") },
      {
        "acme/surface#2": "running",
        "acme/surface#3": "failed",
        "acme/surface#4": "not_analyzed",
      },
    );
    const projection = buildDashboardProjection(entries);

    expect(projection.analyzedEntries.map((entry) => entry.item.number)).toEqual([1]);
    expect(projection.entries.map((entry) => entry.status)).toEqual(["analyzed", "running", "failed", "not_analyzed"]);
    expect(projection.attentionItems).toHaveLength(0);
    expect(projection.highRiskPullRequests).toBe(0);
    expect(projection.metrics).toEqual({ totalChangedLines: 20, linesToReview: 8, estimatedReviewTimeSavedMinutes: 2 });
  });

  it("uses the newest successful analysis as the latest report", () => {
    const entries = buildDashboardAnalysisEntries(
      [pullRequest(1), pullRequest(2)],
      {
        "acme/surface#1": analysis(1, "2026-08-04T00:00:00Z"),
        "acme/surface#2": analysis(2, "2026-08-05T00:00:00Z"),
      },
      {},
    );

    expect(buildDashboardProjection(entries).latestAnalyzed?.item.number).toBe(2);
  });

  it("does not show a latest report or attention items when no PR has a completed analysis", () => {
    const entries = buildDashboardAnalysisEntries(
      [pullRequest(1), pullRequest(2)],
      {},
      { "acme/surface#1": "not_analyzed", "acme/surface#2": "stale" },
    );

    const projection = buildDashboardProjection(entries);

    expect(projection.analyzedEntries).toHaveLength(0);
    expect(projection.latestAnalyzed).toBeNull();
    expect(projection.attentionItems).toHaveLength(0);
    expect(projection.highRiskPullRequests).toBe(0);
  });

  it("uses canonical latest-analysis items while deduplicating high-risk PR metrics", () => {
    const first = analysis(1, "2026-08-04T00:00:00Z");
    first.attention = {
      counts: { mustReview: 1, review: 0, skim: 0, ignore: 0 },
      items: [{ filePath: "src/auth.ts", decision: "must_review", title: "Authentication flow", explanation: "Touches session validation.", startLine: 10, endLine: 12, additions: 3, deletions: 1 }],
    };
    const latest = analysis(2, "2026-08-05T00:00:00Z");
    latest.attention = {
      counts: { mustReview: 0, review: 1, skim: 0, ignore: 1 },
      items: [
        { filePath: "src/api.ts", decision: "review", title: "API contract change", explanation: "Changes response behavior.", startLine: 4, endLine: 8, additions: 5, deletions: 2 },
        { filePath: "README.md", decision: "ignore", title: "Documentation update", explanation: "No executable behavior changed.", startLine: null, endLine: null, additions: 2, deletions: 0 },
      ],
    };

    const projection = buildDashboardProjection(buildDashboardAnalysisEntries(
      [pullRequest(1), pullRequest(2)],
      { "acme/surface#1": first, "acme/surface#2": latest },
      {},
    ));

    expect(projection.latestAnalyzed?.item.number).toBe(2);
    expect(projection.attentionItems.map((item) => item.filePath)).toEqual(["src/api.ts", "README.md"]);
    expect(projection.attentionItems.map((item) => item.tone)).toEqual(["critical", "muted"]);
    expect(projection.highRiskPullRequests).toBe(1);
    expect(projection.metrics.totalChangedLines).toBe(40);
  });

  it("does not reconstruct items from findings when canonical attention is empty", () => {
    const persisted = analysis(1, "2026-08-04T00:00:00Z", [{
      severity: "high",
      category: "correctness",
      title: "Legacy finding",
      explanation: "Legacy data should not override canonical attention.",
      filePath: "src/legacy.ts",
      startLine: 1,
      endLine: 1,
      evidence: "evidence",
      suggestedFix: null,
      confidence: 1,
    }]);
    persisted.attention = { counts: { mustReview: 0, review: 0, skim: 0, ignore: 0 }, items: [] };

    const projection = buildDashboardProjection(buildDashboardAnalysisEntries([pullRequest(1)], { "acme/surface#1": persisted }, {}));

    expect(projection.attentionItems).toHaveLength(0);
    expect(projection.highRiskPullRequests).toBe(0);
  });
});