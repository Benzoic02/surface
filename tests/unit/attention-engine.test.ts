import { describe, expect, it } from "vitest";
import { buildSurfaceAttentionResult, calculateAttentionScore, classifyChangedFile, rankChangedFiles, selectAttentionSurface } from "@/lib/analysis/attention-engine";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import type { SurfaceChangedFile } from "@/lib/github/types";

const context = (files: SurfaceChangedFile[], complete = true): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: { id: "1", number: 9, githubRepositoryId: 123, title: "Mixed change", body: null, repositoryOwner: "acme", repositoryName: "app", repositoryFullName: "acme/app", author: "dev", state: "open", isDraft: false, createdAt: "2026-01-01", updatedAt: "2026-01-01", closedAt: null, url: "https://example.test/pr/9", labels: [], merged: false, baseBranch: "main", headBranch: "feature", baseSha: "base", headSha: "head", additions: files.reduce((sum, file) => sum + file.additions, 0), deletions: files.reduce((sum, file) => sum + file.deletions, 0), changedFiles: files.length },
  changedFiles: files.map((file) => ({ ...file, patchTruncated: false, patchOmitted: file.patch === null })),
  commits: null,
  completeness: { complete, filesTruncated: false, patchesTruncated: !complete, filesOmitted: 0 },
});

const file = (path: string, patch: string | null = "@@ -1 +1 @@\n-old\n+new", overrides: Partial<SurfaceChangedFile> = {}): SurfaceChangedFile => ({ path, status: "modified", additions: 1, deletions: 1, changes: 2, patch, previousFilename: null, isBinary: false, ...overrides });

const classification = (path: string, patch?: string | null, overrides: Partial<SurfaceChangedFile> = {}) => {
  const item = file(path, patch === undefined ? "@@ -1 +1 @@\n-old\n+new" : patch, overrides);
  return classifyChangedFile({ ...item, patchTruncated: false, patchOmitted: item.patch === null }, context([item]));
};

describe("Attention Engine taxonomy", () => {
  it.each(["README.md", "docs/guide.md", "styles/site.css", "ui/card.scss", "state.snap", "dist/generated.js", "src/thing.ts"]) ("classifies low-value path %s", (path) => {
    const result = classification(path);
    expect(result.baseRisk).not.toBe("critical");
  });
  it.each(["auth/middleware.ts", "src/authorization/guard.ts", "db/migrations/001.sql", "src/payments/checkout.ts", ".github/workflows/deploy.yml", "src/api/users.ts", "package-lock.json"]) ("classifies sensitive path %s", (path) => {
    expect(classification(path).categories.length).toBeGreaterThan(0);
  });
  it("combines categories and explains signals", () => {
    const result = classification("auth/middleware.ts", "@@ -1 +1 @@\n-old\n+if (user) await fetch('/api')");
    expect(result.categories).toEqual(expect.arrayContaining(["authentication", "shared_middleware"]));
    expect(result.baseRisk).toBe("critical");
    expect(result.confidence).toBe(0.95);
    expect(result.signals.every((signal) => signal.explanation.length > 0)).toBe(true);
  });
  it("recognizes comment-only and formatting-only patches", () => {
    expect(classification("src/note.ts", "@@ -1 +1 @@\n-// old\n+// new").categories).toContain("comments");
    expect(classification("src/note.ts", "@@ -1 +1 @@\n-  old\n+    old").categories).toContain("formatting");
  });
  it("preserves rename and unavailable patch signals", () => {
    const result = classification("src/new.ts", null, { previousFilename: "src/old.ts", isBinary: true, status: "renamed", additions: 0, deletions: 0, changes: 0 });
    expect(result.categories).toContain("rename");
    expect(result.signals.map((signal) => signal.type)).toEqual(expect.arrayContaining(["binary_file", "patch_unavailable"]));
  });
});

describe("Attention Engine scoring", () => {
  it.each([
    ["conditional", "@@ -1 +1 @@\n-old\n+if (value) return next"],
    ["error handling", "@@ -1 +1 @@\n-old\n+try { run() } catch (error) { retry() }"],
    ["async and external", "@@ -1 +1 @@\n-old\n+const data = await fetch(url)"],
    ["state transition", "@@ -1 +1 @@\n-old\n+dispatch({ type: 'saved' })"],
  ])("detects %s behavior", (_name, patch) => {
    const item = file("src/service.ts", patch);
    const result = calculateAttentionScore(classification("src/service.ts", patch), { hasTestChanges: true, contextComplete: true, filesTruncated: false, patchesTruncated: false }, { ...item, patchTruncated: false, patchOmitted: false });
    expect(result.signals.some((signal) => signal.type === "behavioral_change")).toBe(true);
  });
  it("adds missing-test points only for production changes", () => {
    const item = file("src/service.ts");
    const risk = classification(item.path);
    const noTests = calculateAttentionScore(risk, { hasTestChanges: false, contextComplete: true, filesTruncated: false, patchesTruncated: false }, { ...item, patchTruncated: false, patchOmitted: false });
    const withTests = calculateAttentionScore(risk, { hasTestChanges: true, contextComplete: true, filesTruncated: false, patchesTruncated: false }, { ...item, patchTruncated: false, patchOmitted: false });
    expect(noTests.score - withTests.score).toBe(8);
    const testRisk = classification("tests/service.test.ts");
    expect(calculateAttentionScore(testRisk, { hasTestChanges: false, contextComplete: true, filesTruncated: false, patchesTruncated: false }, { ...file("tests/service.test.ts"), patchTruncated: false, patchOmitted: false }).signals.some((signal) => signal.type === "missing_tests")).toBe(false);
  });
  it("represents incomplete context without inventing impact", () => {
    const result = calculateAttentionScore(classification("src/service.ts"), { hasTestChanges: true, contextComplete: false, filesTruncated: true, patchesTruncated: true }, { ...file("src/service.ts"), patchTruncated: true, patchOmitted: false });
    expect(result.signals.some((signal) => signal.type === "incomplete_context")).toBe(true);
    expect(result.signals.some((signal) => signal.type === "repository_code_graph")).toBe(false);
  });
  it("clamps scores and remains deterministic", () => {
    const item = { ...file("auth/middleware.ts", "+".repeat(1000)), additions: 1000, deletions: 1000, changes: 2000, patchTruncated: false, patchOmitted: false };
    const signals = { hasTestChanges: false, contextComplete: false, filesTruncated: false, patchesTruncated: false };
    const first = calculateAttentionScore(classification(item.path, item.patch), signals, item);
    expect(first.score).toBeGreaterThanOrEqual(0);
    expect(first.score).toBeLessThanOrEqual(100);
    expect(first).toEqual(calculateAttentionScore(classification(item.path, item.patch), signals, item));
  });
});

describe("Attention Engine ranking and compression", () => {
  it("sorts deterministically, preserves identity, and summarizes priorities", () => {
    const input = context([file("README.md"), file("api/users.ts", "@@ -1 +1 @@\n-old\n+if (user) await fetch(url)"), file("auth/middleware.ts", "@@ -1 +1 @@\n-old\n+if (user) await fetch(url)"), file("styles/site.css")]);
    const result = rankChangedFiles(input);
    expect(result.files.map((item) => item.path)).toEqual(["auth/middleware.ts", "api/users.ts", "README.md", "styles/site.css"]);
    expect(new Set(result.files.map((item) => item.path)).size).toBe(result.files.length);
    expect(result.summary.totalFiles).toBe(4);
  });
  it("separates attention, secondary, and low-risk files", () => {
    const result = selectAttentionSurface(rankChangedFiles(context([file("auth/middleware.ts"), file("src/feature.ts"), file("README.md")])))
    expect(result.attentionFiles.some((item) => item.path === "auth/middleware.ts")).toBe(true);
    expect(result.lowRiskFiles.some((item) => item.path === "README.md")).toBe(true);
    expect(result.compression).toMatchObject({ totalFiles: 3, attentionFiles: result.attentionFiles.length });
  });
  it("builds a provider-independent result with PR totals and context", () => {
    const result = buildSurfaceAttentionResult(context([file("README.md"), file("src/service.ts")], false));
    expect(result).toMatchObject({ pullRequest: { id: "1", number: 9, repositoryFullName: "acme/app" }, totalFiles: 2, totalAdditions: 2, totalDeletions: 2, context: { complete: false } });
    expect(result.scoreSignals.every((signal) => typeof signal.points === "number" && signal.explanation)).toBe(true);
  });
});
