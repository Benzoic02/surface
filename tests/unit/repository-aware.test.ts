import { describe, expect, it } from "vitest";
import {
  applyRepositoryContextToAttention,
  assessBlastRadius,
  buildChangeInteractionGraph,
  buildRepositoryContext,
  buildValidationEvidence,
  classifyRepositoryPath,
  extractRepositoryDependencyEdges,
  scorePathSensitivity,
} from "@/lib/analysis/repository-aware";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const context = (files: Array<{ path: string; additions: number; deletions: number; patch: string | null; status: string; previousFilename?: string | null; isBinary?: boolean }>): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: { id: "pr-1", number: 7, githubRepositoryId: 123, title: "Repo-aware", body: null, repositoryOwner: "acme", repositoryName: "app", repositoryFullName: "acme/app", author: "dev", state: "open", isDraft: false, createdAt: "2026-08-27", updatedAt: "2026-08-27", closedAt: null, url: "https://example.test/pr/7", labels: [], merged: false, baseBranch: "main", headBranch: "feature", baseSha: "base", headSha: "head", additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changedFiles: files.length },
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

describe("Repository-aware attention intelligence", () => {
  it("classifies repository paths into semantic buckets", () => {
    expect(classifyRepositoryPath("src/auth/session.ts").classification).toBe("authentication");
    expect(classifyRepositoryPath("supabase/migrations/001_users.sql").classification).toBe("migrations");
    expect(classifyRepositoryPath("README.md").classification).toBe("documentation");
    expect(classifyRepositoryPath("src/components/Button.tsx").classification).toBe("frontend");
  });

  it("scores path sensitivity with explanations and policy-driven values", () => {
    const result = scorePathSensitivity("src/auth/middleware.ts");
    expect(result.score).toBeGreaterThan(70);
    expect(result.signals[0]?.explanation.length).toBeGreaterThan(0);
  });

  it("builds repository dependency edges from common directory patterns", () => {
    const edges = extractRepositoryDependencyEdges(["src/auth/session.ts", "src/api/session.ts", "src/middleware/auth.ts"]);
    expect(edges.length).toBeGreaterThan(0);
    expect(edges[0]?.relationship).toBeDefined();
  });

  it("assesses blast radius with explainable signals", () => {
    const assessment = assessBlastRadius("src/api/users.ts", buildRepositoryContext("app", {
      dependencyEdges: [{ from: "src/api/users.ts", to: "src/shared/types.ts", relationship: "imports", strength: 70, explanation: "Shared contract" }],
    }));

    expect(assessment.level).toBe("critical");
    expect(assessment.signals.some((signal) => signal.explanation.length > 0)).toBe(true);
  });

  it("creates interaction graphs for high-sensitivity changes", () => {
    const graph = buildChangeInteractionGraph([
      { id: "auth-1", filePath: "src/auth/session.ts", categories: ["authentication"], signals: ["auth_sensitive"] },
      { id: "auth-2", filePath: "src/auth/permissions.ts", categories: ["authorization"], signals: ["auth_sensitive"] },
      { id: "ui-1", filePath: "src/components/Button.tsx", categories: ["frontend"], signals: [] },
    ], buildRepositoryContext("app"));

    expect(graph.summary.relatedPairs).toBeGreaterThan(0);
  });

  it("captures validation evidence without forcing a false verdict", () => {
    const evidence = buildValidationEvidence({
      build: { status: "passed" },
      test: { status: "failed", details: "related tests failing" },
      security: { status: "unknown" },
    });

    expect(evidence.test.status).toBe("failed");
    expect(evidence.security.status).toBe("unknown");
  });

  it("applies repository context to attention rankings without inventing exact runtime impact", () => {
    const base = {
      rankedFiles: [
        { path: "src/auth/session.ts", attention: { score: 82 } },
        { path: "README.md", attention: { score: 8 } },
      ],
    };
    const result = applyRepositoryContextToAttention(base, context([
      { path: "src/auth/session.ts", additions: 5, deletions: 0, patch: "@@ -1 +1 @@\n-if (!session) return null\n+if (!session) throw new Error('no-session')", status: "modified" },
      { path: "README.md", additions: 3, deletions: 0, patch: "@@ -1 +1 @@\n-old\n+new", status: "modified" },
    ]), buildRepositoryContext("app"));

    expect(result.rankedFiles[0]?.attention.score).toBeGreaterThan(result.rankedFiles[1]?.attention.score ?? 0);
    expect(result.confidence).toBeGreaterThan(0.5);
  });
});
