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
  it("counts only successful current analysis records and keeps lifecycle-only PRs out of attention", () => {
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
    expect(projection.attentionItems.map((entry) => entry.item.number)).toEqual([1]);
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

  it("does not invent a quiet or ignore state when no PR has a completed analysis", () => {
    const entries = buildDashboardAnalysisEntries(
      [pullRequest(1), pullRequest(2)],
      {},
      { "acme/surface#1": "not_analyzed", "acme/surface#2": "stale" },
    );

    const projection = buildDashboardProjection(entries);

    expect(projection.analyzedEntries).toHaveLength(0);
    expect(projection.attentionItems).toHaveLength(0);
    expect(projection.highRiskPullRequests).toBe(0);
  });
});