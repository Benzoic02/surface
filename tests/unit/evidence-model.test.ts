import { describe, expect, it } from "vitest";
import { buildEvidenceModel, type EvidenceItem, type EvidenceType } from "@/lib/analysis/evidence";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const buildContext = (
  files: Array<{ path: string; additions: number; deletions: number; patch: string | null; status: string; previousFilename?: string | null; isBinary?: boolean }>,
  overrides: Partial<SurfacePullRequestAnalysisInput["completeness"]> = {},
): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "app", fullName: "acme/app" },
  pullRequest: {
    id: "pr-1",
    number: 7,
    githubRepositoryId: 123,
    title: "Evidence",
    body: null,
    repositoryOwner: "acme",
    repositoryName: "app",
    repositoryFullName: "acme/app",
    author: "dev",
    state: "open",
    isDraft: false,
    createdAt: "2026-08-27",
    updatedAt: "2026-08-27",
    closedAt: null,
    url: "https://example.test/pr/7",
    labels: [],
    merged: false,
    baseBranch: "main",
    headBranch: "feature",
    baseSha: "base",
    headSha: "head",
    additions: files.reduce((sum, file) => sum + file.additions, 0),
    deletions: files.reduce((sum, file) => sum + file.deletions, 0),
    changedFiles: files.length,
  },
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
  completeness: {
    complete: true,
    filesTruncated: false,
    patchesTruncated: false,
    filesOmitted: 0,
    ...overrides,
  },
});

const findEvidence = (evidence: EvidenceItem[], type: EvidenceType, signal: string) =>
  evidence.find((item) => item.type === type && item.signal === signal);

describe("Evidence model", () => {
  it("captures a high-risk auth change with direct sensitivity evidence", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 8, deletions: 2, patch: "@@\n-if (!session) return null\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "sensitivity", "auth_sensitive_path");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
    expect(item?.directness).toBe("direct");
    expect(item?.strength).toBeGreaterThan(0);
    expect(model.riskFactors).toEqual(expect.arrayContaining(["auth_sensitive_path"]));
  });

  it("reduces attention when the risky change also includes tests", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 8, deletions: 2, patch: "@@\n-if (!session) return null\n+if (!session) throw new Error('missing session')\n", status: "modified" },
      { path: "tests/auth-session.test.ts", additions: 12, deletions: 1, patch: "@@\n+expect(() => validateSession()).not.toThrow()\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "test", "tests_updated");

    expect(item).toMatchObject({ direction: "decreases_attention", directness: "direct" });
    expect(model.mitigatingFactors).toEqual(expect.arrayContaining(["tests_updated"]));
  });

  it("records failed CI as increasing attention and sets validation status failed", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 6, deletions: 2, patch: "@@\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context, {
      build: { status: "failed", details: "Build failed" },
      test: { status: "failed", details: "Tests failed" },
      lint: { status: "unknown", details: "No lint data" },
      security: { status: "unknown", details: "No security data" },
      dependency: { status: "unknown", details: "No dependency data" },
      deployment: { status: "unknown", details: "No deployment data" },
    });

    expect(model.validationState.status).toBe("failed");
    expect(findEvidence(model.evidence, "validation", "ci_failed")).toMatchObject({ direction: "increases_attention" });
  });

  it("records passing CI as mitigating evidence", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 4, deletions: 1, patch: "@@\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context, {
      build: { status: "passed", details: "Build passed" },
      test: { status: "passed", details: "Test passed" },
      lint: { status: "passed", details: "Lint passed" },
      security: { status: "unknown", details: "No security data" },
      dependency: { status: "passed", details: "Dependencies resolved" },
      deployment: { status: "unknown", details: "No deployment data" },
    });

    expect(model.validationState.status).toBe("passed");
    expect(findEvidence(model.evidence, "validation", "ci_passed")).toMatchObject({ direction: "decreases_attention" });
  });

  it("marks missing CI as uncertainty instead of safe", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 4, deletions: 1, patch: "@@\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context, {
      build: { status: "unknown", details: "No build data" },
      test: { status: "unknown", details: "No test data" },
      lint: { status: "unknown", details: "No lint data" },
      security: { status: "unknown", details: "No security data" },
      dependency: { status: "unknown", details: "No dependency data" },
      deployment: { status: "unknown", details: "No deployment data" },
    });

    expect(model.validationState.status).toBe("unknown");
    expect(model.uncertainty).toEqual(expect.arrayContaining(["validation_unavailable"]));
    expect(findEvidence(model.evidence, "validation", "validation_missing")).toMatchObject({ direction: "increases_attention" });
  });

  it("treats large low-risk documentation changes as low attention with small risk factors", () => {
    const context = buildContext([
      { path: "README.md", additions: 200, deletions: 40, patch: "@@\n+new docs\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    expect(model.riskFactors).not.toEqual(expect.arrayContaining(["auth_sensitive_path"]));
    expect(model.mitigatingFactors).toEqual(expect.arrayContaining(["documentation_only"]));
  });

  it("keeps small high-risk changes highly visible", () => {
    const context = buildContext([
      { path: "src/middleware/auth.ts", additions: 3, deletions: 1, patch: "@@\n-if (user) return false\n+if (user && !isAllowed(user)) return false\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "behavioral", "authorization_behavior");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
    expect(item?.strength).toBeGreaterThan(0);
  });

  it("records repository shared dependencies as repository evidence", () => {
    const context = buildContext([
      { path: "src/shared/auth.ts", additions: 5, deletions: 1, patch: "@@\n+const sharedState = true\n", status: "modified" },
      { path: "src/api/session.ts", additions: 5, deletions: 1, patch: "@@\n+validateSession(sharedState)\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    expect(findEvidence(model.evidence, "repository", "shared_dependency")).toMatchObject({ direction: "increases_attention" });
  });

  it("groups multiple risky hunks into interaction evidence", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 8, deletions: 2, patch: "@@\n+if (!session) throw new Error('missing')\n", status: "modified" },
      { path: "src/middleware/auth.ts", additions: 4, deletions: 1, patch: "@@\n+if (user && !isAllowed(user)) return false\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "interaction", "related_risky_changes");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
  });

  it("flags incomplete patch data without assuming safe behavior", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 0, deletions: 0, patch: null, status: "modified" },
    ], { patchesTruncated: true, complete: false });

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "sensitivity", "missing_patch");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
    expect(model.uncertainty).toEqual(expect.arrayContaining(["patch_unavailable"]));
  });

  it("flags binary files as uncertainty and does not treat them as safe", () => {
    const context = buildContext([
      { path: "assets/logo.bin", additions: 0, deletions: 0, patch: null, status: "modified", isBinary: true },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "sensitivity", "binary_file");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
    expect(model.uncertainty).toEqual(expect.arrayContaining(["binary_file"]));
  });

  it("notices renamed files as a direct but lower-confidence signal", () => {
    const context = buildContext([
      { path: "src/new-session.ts", additions: 0, deletions: 0, patch: "@@\n-old\n+new\n", status: "renamed", previousFilename: "src/old-session.ts" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "sensitivity", "renamed_file");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
    expect(item?.confidence).toBeLessThan(1);
  });

  it("records missing test evidence as attention-increasing", () => {
    const context = buildContext([
      { path: "src/api/session.ts", additions: 6, deletions: 1, patch: "@@\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "test", "missing_tests");

    expect(item).toBeTruthy();
    expect(item?.direction).toBe("increases_attention");
  });

  it("adds positive mitigating evidence for isolated low-risk changes", () => {
    const context = buildContext([
      { path: "src/ui/button.tsx", additions: 2, deletions: 1, patch: "@@\n+className={size}\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const item = findEvidence(model.evidence, "repository", "isolated_change");

    expect(item).toMatchObject({ direction: "decreases_attention" });
  });

  it("deduplicates repeated evidence for identical signals", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 8, deletions: 2, patch: "@@\n-if (!session) return null\n+if (!session) throw new Error('missing session')\n", status: "modified" },
      { path: "src/auth/session.ts", additions: 2, deletions: 1, patch: "@@\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context);
    const signalMatches = model.evidence.filter((item) => item.signal === "auth_sensitive_path");

    expect(signalMatches).toHaveLength(1);
  });

  it("supports low-confidence high-attention cases when context is incomplete", () => {
    const context = buildContext([
      { path: "src/auth/session.ts", additions: 8, deletions: 2, patch: "@@\n-if (!session) return null\n+if (!session) throw new Error('missing session')\n", status: "modified" },
    ], { complete: false, filesTruncated: true, patchesTruncated: true, filesOmitted: 1 });

    const model = buildEvidenceModel(context);
    expect(model.confidence).toBeLessThan(1);
    expect(model.riskFactors).toEqual(expect.arrayContaining(["auth_sensitive_path"]));
  });

  it("supports high-confidence medium-attention cases with direct positive validation", () => {
    const context = buildContext([
      { path: "src/ui/button.tsx", additions: 4, deletions: 1, patch: "@@\n+const className = 'primary'\n", status: "modified" },
    ]);

    const model = buildEvidenceModel(context, {
      build: { status: "passed", details: "Build passed" },
      test: { status: "passed", details: "Tests passed" },
      lint: { status: "passed", details: "Lint passed" },
      security: { status: "unknown", details: "No data" },
      dependency: { status: "passed", details: "Dependencies fine" },
      deployment: { status: "unknown", details: "No deployment data" },
    });

    expect(model.confidence).toBeGreaterThan(0.5);
    expect(model.validationState.status).toBe("passed");
    expect(model.mitigatingFactors.length).toBeGreaterThan(0);
  });
});
