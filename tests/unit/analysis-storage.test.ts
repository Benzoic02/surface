import { describe, expect, it } from "vitest";
import { buildAnalysisReportRecord, buildPullRequestRecord } from "@/lib/analysis/storage";

describe("analysis storage helpers", () => {
  it("maps a SurfaceAnalysisResult into a database-safe report payload", () => {
    const result = {
      pullRequest: { id: "pr-123", number: 5, repositoryFullName: "Benzoic02/surface" },
      repository: { owner: "Benzoic02", name: "surface", fullName: "Benzoic02/surface" },
      provider: "google-gemini",
      model: "gemini-2.5-flash",
      analyzedAt: "2026-08-23T13:02:29.760Z",
      status: "completed" as const,
      context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
      summary: "The PR looks fine.",
      findings: [
        {
          severity: "medium" as const,
          category: "correctness" as const,
          title: "Review the helper call",
          explanation: "This handler returns before validation.",
          filePath: "src/helpers.ts",
          startLine: 8,
          endLine: 12,
          evidence: "The function returns early.",
          suggestedFix: "Move validation before return.",
          confidence: 0.82,
        },
      ],
    };

    expect(buildAnalysisReportRecord(result)).toMatchObject({
      status: "completed",
      summary: "The PR looks fine.",
      findingsCount: 1,
      severities: ["medium"],
      provider: "google-gemini",
      model: "gemini-2.5-flash",
    });
  });

  it("creates a pull request persistence record from GitHub metadata", () => {
    const record = buildPullRequestRecord({
      userId: "user-1",
      repositoryOwner: "Benzoic02",
      repositoryName: "surface",
      repositoryFullName: "Benzoic02/surface",
      githubPrNumber: 5,
      title: "feat: add GitHub authentication foundation",
      authorLogin: "Benzoic02",
      state: "closed",
      url: "https://github.com/Benzoic02/surface/pull/5",
    });

    expect(record).toMatchObject({
      user_id: "user-1",
      repository_owner: "Benzoic02",
      repository_name: "surface",
      repository_full_name: "Benzoic02/surface",
      github_pr_number: 5,
      title: "feat: add GitHub authentication foundation",
      state: "closed",
    });
  });
});
