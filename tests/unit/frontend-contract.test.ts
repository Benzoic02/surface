import { describe, expect, it } from "vitest";
import { buildAssessmentView } from "@/lib/analysis/frontend-contract";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";

describe("frontend assessment contract", () => {
  it("hydrates the canonical analysis into a frontend-safe assessment view", () => {
    const assessment = {
      pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
      repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
      provider: "surface-deterministic",
      model: "surface-attention-v1",
      analyzedAt: "2026-08-27T00:00:00Z",
      status: "completed",
      context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
      summary: "Authentication and permission checks require a human review.",
      findings: [
        {
          severity: "critical",
          category: "security",
          title: "Session validation changed",
          explanation: "Session validation is in the authentication boundary.",
          filePath: "src/auth/session.ts",
          startLine: 12,
          endLine: 40,
          evidence: "Authentication boundary changed.",
          suggestedFix: null,
          confidence: 0.99,
        },
        {
          severity: "medium",
          category: "correctness",
          title: "Permission guard updated",
          explanation: "Authorization flow changed for one surface.",
          filePath: "src/auth/guards.ts",
          startLine: 21,
          endLine: 44,
          evidence: "Guard logic changed.",
          suggestedFix: "Verify route coverage.",
          confidence: 0.45,
        },
      ],
    } satisfies SurfaceAnalysisResult;

    const view = buildAssessmentView(assessment, { status: "completed" as const });

    expect(view.priority).toBe("must_review");
    expect(view.reviewDecision).toBe("must_review");
    expect(view.status).toBe("completed");
    expect(view.overallScore).toBeGreaterThan(0);
    expect(view.confidenceLabel).toMatch(/Low confidence|Moderate confidence|High confidence/);
    expect(view.primaryDriver).toContain("auth");
    expect(view.evidence.length).toBeGreaterThan(0);
    expect(view.riskFactors.some((factor) => factor.toLowerCase().includes("session") || factor.toLowerCase().includes("security"))).toBe(true);
    expect(view.uncertainty[0]).toMatch(/confidence|context/i);
  });

  it("returns a clear not-analyzed state when no analysis exists", () => {
    const view = buildAssessmentView(null);

    expect(view.status).toBe("not_analyzed");
    expect(view.priority).toBe("ignore");
    expect(view.summary).toContain("not been analyzed yet");
    expect(view.primaryDriver).toBeNull();
  });

  it("preserves queued, running, stale, and failed lifecycle states when no result exists yet", () => {
    expect(buildAssessmentView(null, { status: "queued" as const }).status).toBe("queued");
    expect(buildAssessmentView(null, { status: "running" as const }).summary).toMatch(/analyzing|currently analyzing/i);
    expect(buildAssessmentView(null, { status: "failed" as const }).status).toBe("failed");
    expect(buildAssessmentView(null, { status: "stale" as const }).summary).toMatch(/stale|changed after/i);
  });
});
