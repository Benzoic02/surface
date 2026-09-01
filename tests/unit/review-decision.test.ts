import { describe, expect, it } from "vitest";
import { buildReviewDecision } from "@/lib/analysis/review-decision";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const context = (files: Array<{ path: string; additions: number; deletions: number; patch: string | null; status: string; previousFilename?: string | null; isBinary?: boolean }>, overrides: Partial<SurfacePullRequestAnalysisInput> = {}): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: { id: "pr-1", number: 7, title: "Review decision test", body: null, repositoryOwner: "acme", repositoryName: "app", repositoryFullName: "acme/app", author: "dev", state: "open", isDraft: false, createdAt: "2026-08-27", updatedAt: "2026-08-27", closedAt: null, url: "https://example.test/pr/7", labels: [], merged: false, baseBranch: "main", headBranch: "feature", baseSha: "base", headSha: "head", additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changedFiles: files.length },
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
  ...overrides,
});

const makeDecision = (files: Array<{ path: string; additions: number; deletions: number; patch: string | null; status: string; previousFilename?: string | null; isBinary?: boolean }>, validationOverrides: Partial<SurfacePullRequestAnalysisInput["repository"]> = {}) => {
  const input = context(files, { completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 } } as never);
  const assessment = buildSurfaceAttentionResult(input, {
    build: { status: "unknown" },
    test: { status: "unknown" },
    lint: { status: "unknown" },
    security: { status: "unknown" },
    dependency: { status: "unknown" },
    deployment: { status: "unknown" },
  });
  return buildReviewDecision(assessment);
};

describe("Review Decision Engine", () => {
  it("classifies a critical auth change as must_review", () => {
    const result = makeDecision([
      {
        path: "src/auth/session.ts",
        additions: 16,
        deletions: 6,
        status: "modified",
        patch: "@@ -10,5 +10,8 @@\n-if (!session) return null;\n+if (!session) throw new Error('missing session');\n+const token = await refreshToken();\n+if (!token) return null;",
      },
    ]);

    expect(result.unitDecisions[0]?.decision).toBe("must_review");
    expect(result.unitDecisions[0]?.riskFactors.some((factor) => factor.includes("auth") || factor.includes("session") || factor.includes("authorization"))).toBe(true);
  });

  it("treats a small security-sensitive change as must_review", () => {
    const result = makeDecision([
      {
        path: "src/security/validate.ts",
        additions: 4,
        deletions: 2,
        status: "modified",
        patch: "@@ -3 +3 @@\n-if (user && user.role === 'admin') return true;\n+if (user && user.role === 'admin' && isAllowed(user)) return true;",
      },
    ]);

    expect(result.unitDecisions[0]?.decision).toBe("must_review");
    expect(result.unitDecisions[0]?.confidence).toBeGreaterThan(0.55);
  });

  it("ignores a large documentation-only change", () => {
    const result = makeDecision([
      {
        path: "docs/architecture.md",
        additions: 120,
        deletions: 80,
        status: "modified",
        patch: "@@ -12,12 +12,20 @@\n-Old text\n+New text describing architecture in more detail\n+Additional details about the deployment story.",
      },
    ]);

    expect(result.unitDecisions[0]?.decision).toBe("ignore");
    expect(result.prDecision.overallDecision).toBe("ignore");
  });

  it("keeps tested localized behavioral change in the skim band", () => {
    const result = makeDecision([
      {
        path: "src/item.ts",
        additions: 9,
        deletions: 3,
        status: "modified",
        patch: "@@ -4 +4 @@\n-if (!item) return null;\n+if (!item) return null;\n+return item.preview ?? item.name;",
      },
      {
        path: "tests/item.test.ts",
        additions: 8,
        deletions: 0,
        status: "modified",
        patch: "@@ -1 +1 @@\n+it('returns preview fallback', () => {});",
      },
    ]);

    expect(["skim", "review"]).toContain(result.unitDecisions[0]?.decision ?? "");
  });

  it("elevates shared dependency changes to review or must_review", () => {
    const result = makeDecision([
      {
        path: "src/shared/serializer.ts",
        additions: 22,
        deletions: 8,
        status: "modified",
        patch: "@@ -9 +9 @@\n-export function serialize() {\n+export function serialize(data, options) {\n+  return JSON.stringify(data, null, options?.space ?? 0);\n", 
      },
    ]);

    expect(["review", "must_review"]).toContain(result.unitDecisions[0]?.decision ?? "");
  });

  it("promotes the decision when risky hunks interact", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 12, deletions: 3, patch: "@@ -1 +1 @@\n-if (!session) return;\n+if (!session) throw new Error('session missing');", status: "modified" },
      { path: "src/middleware/auth.ts", additions: 10, deletions: 2, patch: "@@ -1 +1 @@\n-if (!user) return false;\n+if (!user || !isAllowed(user)) return false;", status: "modified" },
    ]));

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions.some((item) => item.decision === "must_review")).toBe(true);
    expect(decision.prDecision.overallDecision).toBe("must_review");
  });

  it("escalates when validation fails", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 7, deletions: 1, patch: "@@ -1 +1 @@\n-if (!session) return null;\n+if (!session) throw new Error('missing session');", status: "modified" },
    ]), {
      build: { status: "failed", details: "build failed" },
      test: { status: "failed", details: "tests failed" },
      lint: { status: "unknown" },
      security: { status: "unknown" },
      dependency: { status: "unknown" },
      deployment: { status: "unknown" },
    });

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions[0]?.validationState).toBe("failed");
    expect(decision.unitDecisions[0]?.decision).toBe("must_review");
  });

  it("records passing validation as mitigating evidence", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/ui/card.tsx", additions: 7, deletions: 2, patch: "@@ -1 +1 @@\n-<div>{title}</div>\n+<div>{title}</div>\n+<span>{hint}</span>", status: "modified" },
    ]), {
      build: { status: "passed" },
      test: { status: "passed" },
      lint: { status: "passed" },
      security: { status: "passed" },
      dependency: { status: "unknown" },
      deployment: { status: "unknown" },
    });

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions[0]?.mitigatingFactors.length).toBeGreaterThan(0);
    expect(decision.unitDecisions[0]?.validationState).toBe("passed");
    expect(["skim", "ignore"]).toContain(decision.unitDecisions[0]?.decision ?? "");
  });

  it("does not silently ignore incomplete context", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/api/route.ts", additions: 5, deletions: 2, patch: "@@ -1 +1 @@\n-return { ok: true };\n+return { ok: false };", status: "modified" },
    ], { completeness: { complete: false, filesTruncated: true, patchesTruncated: true, filesOmitted: 1 } } as never));

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions[0]?.uncertainty).toEqual(expect.arrayContaining([expect.stringMatching(/incomplete|missing|patch|context/i)]));
    expect(["review", "must_review", "skim"]).toContain(decision.unitDecisions[0]?.decision ?? "");
  });

  it("handles binary files safely without pretending they are risk-free", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "assets/logo.bin", additions: 0, deletions: 0, patch: null, status: "modified", isBinary: true },
    ]));

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions[0]?.decision).toBe("review");
    expect(decision.unitDecisions[0]?.uncertainty).toEqual(expect.arrayContaining([expect.stringMatching(/binary/i)]));
  });

  it("handles renamed files without misclassifying them as safe", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 0, deletions: 0, status: "renamed", previousFilename: "src/auth/legacy-session.ts", patch: "@@ -1 +1 @@\n-renamed\n+renamed", isBinary: false },
    ]));

    const decision = buildReviewDecision(assessment);
    expect(["review", "must_review"]).toContain(decision.unitDecisions[0]?.decision ?? "");
  });

  it("returns a skim or ignore PR-level decision when nothing is promoted", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "README.md", additions: 3, deletions: 1, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
      { path: "docs/guides.md", additions: 2, deletions: 1, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]));

    const decision = buildReviewDecision(assessment);
    expect(["skim", "ignore"]).toContain(decision.prDecision.overallDecision);
    expect(decision.prDecision.compressedSummary).toMatch(/No|documentation|low/i);
  });

  it("can represent a mixed PR with all four decision levels", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 12, deletions: 4, patch: "@@ -1 +1 @@\n-if (!session) return null;\n+if (!session) throw new Error('missing');", status: "modified" },
      { path: "src/shared/serialize.ts", additions: 10, deletions: 2, patch: "@@ -1 +1 @@\n-serialize(value)\n+serialize(value, opts)\n+return JSON.stringify(value, null, opts?.space);", status: "modified" },
      { path: "src/feature.ts", additions: 8, deletions: 2, patch: "@@ -1 +1 @@\n-if (!result) return false;\n+if (!result) return false;\n+return result.enabled;", status: "modified" },
      { path: "README.md", additions: 5, deletions: 2, patch: "@@ -1 +1 @@\n-old\n+new docs", status: "modified" },
    ]));

    const decision = buildReviewDecision(assessment);
    expect(decision.unitDecisions.map((item) => item.decision)).toEqual(expect.arrayContaining(["must_review", "review", "skim", "ignore"]));
  });

  it("is deterministic across repeated calls", () => {
    const assessment = buildSurfaceAttentionResult(context([
      { path: "src/auth/session.ts", additions: 9, deletions: 1, patch: "@@ -1 +1 @@\n-if (!session) return;\n+if (!session) throw;", status: "modified" },
      { path: "README.md", additions: 2, deletions: 0, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]));

    const first = buildReviewDecision(assessment);
    const second = buildReviewDecision(assessment);
    expect(first).toEqual(second);
  });
});
