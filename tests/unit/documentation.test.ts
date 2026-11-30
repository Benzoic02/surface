import { describe, expect, it } from "vitest";
import {
  classifyDocumentationChange,
  documentationDescriptionLibrary,
  selectDocumentationDescription,
  type DocumentationDiffType,
} from "@/lib/analysis/documentation";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import { buildReviewDecision } from "@/lib/analysis/review-decision";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import type { SurfaceChangedFile } from "@/lib/github/types";

const file = (path: string, patch: string, overrides: Partial<SurfaceChangedFile> = {}): SurfaceChangedFile => ({
  path,
  status: "modified",
  additions: patch.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++" )).length,
  deletions: patch.split("\n").filter((line) => line.startsWith("-") && !line.startsWith("---")).length,
  changes: 2,
  patch,
  previousFilename: null,
  isBinary: false,
  ...overrides,
});

const context = (files: SurfaceChangedFile[]): SurfacePullRequestAnalysisInput => ({
  repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
  pullRequest: {
    id: "pr-docs",
    number: 12,
    githubRepositoryId: 123,
    title: "Documentation classification",
    body: null,
    repositoryOwner: "acme",
    repositoryName: "surface",
    repositoryFullName: "acme/surface",
    author: "dev",
    state: "open",
    isDraft: false,
    createdAt: "2026-09-01",
    updatedAt: "2026-09-01",
    closedAt: null,
    url: "https://example.test/pr/12",
    labels: [],
    merged: false,
    baseBranch: "main",
    headBranch: "docs",
    baseSha: "base",
    headSha: "head",
    additions: files.reduce((sum, item) => sum + item.additions, 0),
    deletions: files.reduce((sum, item) => sum + item.deletions, 0),
    changedFiles: files.length,
  },
  changedFiles: files.map((item) => ({ ...item, patchTruncated: false, patchOmitted: item.patch === null })),
  commits: null,
  completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
});

function classify(path: string, patch: string, files: SurfaceChangedFile[] = []) {
  return classifyDocumentationChange(file(path, patch), [file(path, patch), ...files]);
}

function decide(files: SurfaceChangedFile[]) {
  const assessment = buildSurfaceAttentionResult(context(files));
  return buildReviewDecision(assessment);
}

describe("documentation diff taxonomy", () => {
  it.each([
    ["docs_copy_edit", "README.md", "@@ -1 +1 @@\n-Old wording\n+New wording"],
    ["docs_formatting", "docs/guide.md", "@@ -1 +1 @@\n-  Existing line\n+    Existing line"],
    ["docs_example_update", "README.md", "@@ -1 +1 @@\n-npm install foo\n+npm install foo@latest"],
    ["docs_api_reference", "docs/api-reference.md", "@@ -1 +1 @@\n-Endpoint details\n+The API endpoint parameter reference returns a response."],
    ["docs_configuration", "docs/deployment.md", "@@ -1 +1 @@\n-Set the app\n+Set the production environment variable before deployment."],
    ["docs_security_guidance", "docs/authentication.md", "@@ -1 +1 @@\n-Use login\n+Configure OAuth authentication with protected tokens during login setup."],
    ["docs_migration_or_upgrade", "docs/migrations.md", "@@ -1 +1 @@\n-Upgrade later\n+Upgrade from v1 to v2 by running the migration and rollback step."],
    ["docs_behavioral_contract", "docs/contracts.md", "@@ -1 +1 @@\n-The system works\n+The contract requires validation and returns an error after retry."],
    ["docs_generated_or_machine_output", "docs/generated/api.md", "@@ -1 +1 @@\n-Old generated output\n+New generated output"],
    ["docs_mixed_or_ambiguous", "docs/workflow.md", "@@ -1 +1 @@\n-jobs: old\n+jobs: new\n  steps: run"],
  ] as Array<[DocumentationDiffType, string, string]>) ("classifies %s", (expected, path, patch) => {
    expect(classify(path, patch)?.type).toBe(expected);
  });

  it("uses ignore defaults for routine documentation and meaningful defaults for promoted types", () => {
    expect(classify("README.md", "@@ -1 +1 @@\n-Old wording\n+New wording")?.defaultDecision).toBe("ignore");
    expect(classify("docs/authentication.md", "@@ -1 +1 @@\n-Use login\n+Configure OAuth authentication with protected tokens during login setup")?.defaultDecision).toBe("skim");
    expect(classify("docs/migrations.md", "@@ -1 +1 @@\n-Upgrade later\n+Upgrade from v1 to v2 by running the migration")?.defaultDecision).toBe("skim");
  });

  it("does not promote security keywords without security behavior", () => {
    const result = classify("README.md", "@@ -1 +1 @@\n-Security matters\n+Authentication is an important concept in security.");
    expect(result?.type).toBe("docs_copy_edit");
    expect(result?.defaultDecision).toBe("ignore");
  });

  it("keeps documentation contextual without duplicating an auth finding", () => {
    const docs = file("docs/authentication.md", "@@ -1 +1 @@\n-Use login\n+Configure OAuth authentication with protected tokens during login setup");
    const auth = file("src/auth/session.ts", "@@ -1 +1 @@\n-if (!session) return null;\n+if (!session || !hasPermission(session)) throw new Error('denied');");
    const result = decide([docs, auth]);
    const documentationDecision = result.unitDecisions.find((item) => item.filePath === docs.path);
    const authDecision = result.unitDecisions.find((item) => item.filePath === auth.path);

    expect(documentationDecision?.documentationType).toBe("docs_security_guidance");
    expect(documentationDecision?.decision).toBe("skim");
    expect(authDecision?.decision).toBe("must_review");
    expect(result.rankedDecisions.filter((item) => item.filePath === docs.path || item.filePath === auth.path)).toHaveLength(2);
  });

  it("classifies mixed docs as normal-engine input instead of applying a documentation downgrade", () => {
    const docs = file("docs/workflow.md", "@@ -1 +1 @@\n-jobs: old\n+jobs: new\n  steps: run");
    const result = decide([docs]);
    const decision = result.unitDecisions[0];
    expect(decision?.documentationType).toBe("docs_mixed_or_ambiguous");
    expect(decision?.title).not.toBe("Documentation-only change");
  });
});

describe("documentation descriptions", () => {
  it("provides eight deterministic alternatives for every documentation type", () => {
    const library = documentationDescriptionLibrary();
    for (const descriptions of Object.values(library)) {
      expect(descriptions).toHaveLength(8);
      expect(new Set(descriptions).size).toBe(8);
    }
  });

  it("varies descriptions from stable diff characteristics without the generic fallback", () => {
    const classifications = [
      classify("README.md", "@@ -1 +1 @@\n-Old wording\n+New wording"),
      classify("docs/guide.md", "@@ -2 +2 @@\n-Old guidance\n+New guidance"),
      classify("docs/overview.md", "@@ -3 +3 @@\n-Old explanation\n+New explanation"),
    ].filter((value): value is NonNullable<typeof value> => Boolean(value));
    const descriptions = classifications.map((classification, index) => selectDocumentationDescription(classification, {
      filePath: ["README.md", "docs/guide.md", "docs/overview.md"][index] ?? "docs/guide.md",
      additions: index + 1,
      deletions: 1,
    }));

    expect(new Set(descriptions).size).toBeGreaterThan(1);
    expect(descriptions.every((description) => !description.includes("documentation-only and has no meaningful runtime impact"))).toBe(true);
    expect(descriptions).toEqual(classifications.map((classification, index) => selectDocumentationDescription(classification, {
      filePath: ["README.md", "docs/guide.md", "docs/overview.md"][index] ?? "docs/guide.md",
      additions: index + 1,
      deletions: 1,
    })));
  });
});
