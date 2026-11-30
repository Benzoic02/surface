import { describe, expect, it } from "vitest";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import {
  buildAttentionReasoningContext,
  GeminiReasoningProvider,
  reasonAboutAttention,
  sanitizeReasoningOutput,
} from "@/lib/analysis/reasoning";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const context = (files: Array<{ path: string; additions: number; deletions: number; patch: string | null; status: string; previousFilename?: string | null; isBinary?: boolean }>): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: { id: "pr-1", number: 7, githubRepositoryId: 123, title: "Auth boundary update", body: null, repositoryOwner: "acme", repositoryName: "app", repositoryFullName: "acme/app", author: "dev", state: "open", isDraft: false, createdAt: "2026-08-27", updatedAt: "2026-08-27", closedAt: null, url: "https://example.test/pr/7", labels: [], merged: false, baseBranch: "main", headBranch: "feature", baseSha: "base", headSha: "head", additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changedFiles: files.length },
  changedFiles: files.map((file) => ({
    path: file.path,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    changes: file.additions + file.deletions,
    patch: file.patch,
    previousFilename: file.previousFilename ?? null,
    isBinary: file.isBinary ?? false,
    patchTruncated: false,
    patchOmitted: file.patch === null,
  })),
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
});

describe("AI reasoning layer", () => {
  it("skips AI reasoning when there are no promoted units", async () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "README.md", additions: 5, deletions: 2, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]));

    const reasoning = await reasonAboutAttention(assessment, new GeminiReasoningProvider());

    expect(reasoning.findings).toHaveLength(0);
    expect(reasoning.recommendedReviewOrder).toHaveLength(0);
  });

  it("selects only promoted files and excludes ignored files from context", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 8, deletions: 1, patch: "@@ -1 +1 @@\n-if (!session) return null\n+if (!session) throw new Error('missing session')", status: "modified" },
      { path: "src/middleware/auth.ts", additions: 4, deletions: 1, patch: "@@ -1 +1 @@\n-if (user) return false\n+if (user && !isAllowed(user)) return false", status: "modified" },
      { path: "README.md", additions: 4, deletions: 0, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]));

    const reasoningContext = buildAttentionReasoningContext(assessment);

    expect(reasoningContext.promotedUnits.length).toBeGreaterThan(0);
    expect(reasoningContext.promotedUnits.every((unit) => unit.filePath !== "README.md")).toBe(true);
    expect(reasoningContext.omittedFiles.some((file) => file === "README.md")).toBe(true);
  });

  it("rejects unsupported findings and malformed severity", () => {
    const reasoning = sanitizeReasoningOutput({
      executiveSummary: "Valid summary",
      attentionNarrative: "Narrative",
      keyRisks: ["risk"],
      importantRelationships: ["rel"],
      recommendedReviewOrder: [{ order: 1, filePath: "src/auth/session.ts", reason: "test" }],
      confidence: "high_confidence",
      uncertainty: [],
      findings: [{
        title: "Bad finding",
        severity: "high",
        explanation: "This invents a file.",
        filePath: "src/does-not-exist.ts",
        startLine: 10,
        endLine: 20,
        evidence: [],
        recommendation: "Review it",
        confidence: "low_confidence",
      }],
    }, new Set(["src/auth/session.ts"]));

    expect(reasoning.findings).toHaveLength(0);
  });

  it("returns a safe fallback when the provider fails", async () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 8, deletions: 1, patch: "@@ -1 +1 @@\n-if (!session) return null\n+if (!session) throw new Error('missing session')", status: "modified" },
    ]));

    const reasoning = await reasonAboutAttention(assessment, {
      name: "failing-provider",
      async reason() {
        throw new Error("provider down");
      },
    });

    expect(reasoning.confidence).toBe("insufficient_evidence");
    expect(reasoning.findings).toHaveLength(0);
  });

  it("is deterministic for identical input", async () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 8, deletions: 1, patch: "@@ -1 +1 @@\n-if (!session) return null\n+if (!session) throw new Error('missing session')", status: "modified" },
      { path: "src/middleware/auth.ts", additions: 4, deletions: 1, patch: "@@ -1 +1 @@\n-if (user) return false\n+if (user && !isAllowed(user)) return false", status: "modified" },
      { path: "README.md", additions: 2, deletions: 0, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]));

    const first = await reasonAboutAttention(assessment, new GeminiReasoningProvider());
    const second = await reasonAboutAttention(assessment, new GeminiReasoningProvider());

    expect(first).toEqual(second);
  });
});
