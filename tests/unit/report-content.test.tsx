import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ReportContent, buildAttentionSummary } from "@/components/reports/ReportContent";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

describe("report content attention summary", () => {
  it("derives a four-tier attention summary from real findings", () => {
    const summary = buildAttentionSummary({
      pullRequest: {
        id: "pr-1",
        number: 42,
        githubRepositoryId: 123,
        title: "Auth hardening",
        body: "Auth logic change",
        repositoryOwner: "acme",
        repositoryName: "surface",
        repositoryFullName: "acme/surface",
        author: "dev",
        state: "open",
        isDraft: false,
        createdAt: "2026-08-27T00:00:00Z",
        updatedAt: "2026-08-27T00:00:00Z",
        closedAt: null,
        url: "https://example.com/pr/42",
        labels: [],
        merged: false,
        baseBranch: "main",
        headBranch: "feature/auth",
        baseSha: "base",
        headSha: "head",
        additions: 40,
        deletions: 8,
        changedFiles: 4,
      },
      changedFiles: [
        { path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 3, changes: 13, patch: "@@\n+auth", previousFilename: null, isBinary: false },
        { path: "src/permissions.ts", status: "modified", additions: 5, deletions: 1, changes: 6, patch: "@@\n+check", previousFilename: null, isBinary: false },
        { path: "README.md", status: "modified", additions: 2, deletions: 0, changes: 2, patch: "@@\n+docs", previousFilename: null, isBinary: false },
      ],
      context: {
        repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
        pullRequest: {
          id: "pr-1",
          number: 42,
          githubRepositoryId: 123,
          title: "Auth hardening",
          body: "Auth logic change",
          repositoryOwner: "acme",
          repositoryName: "surface",
          repositoryFullName: "acme/surface",
          author: "dev",
          state: "open",
          isDraft: false,
          createdAt: "2026-08-27T00:00:00Z",
          updatedAt: "2026-08-27T00:00:00Z",
          closedAt: null,
          url: "https://example.com/pr/42",
          labels: [],
          merged: false,
          baseBranch: "main",
          headBranch: "feature/auth",
          baseSha: "base",
          headSha: "head",
          additions: 40,
          deletions: 8,
          changedFiles: 4,
        },
        changedFiles: [
          { path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 3, changes: 13, patch: "@@\n+auth", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
          { path: "src/permissions.ts", status: "modified", additions: 5, deletions: 1, changes: 6, patch: "@@\n+check", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
          { path: "README.md", status: "modified", additions: 2, deletions: 0, changes: 2, patch: "@@\n+docs", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false },
        ],
        commits: null,
        completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
      } satisfies SurfacePullRequestAnalysisInput,
      analysis: {
        pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
        repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
        provider: "google-gemini",
        model: "gemini-2.5-flash",
        analyzedAt: "2026-08-27T00:00:00Z",
        status: "completed",
        context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
        summary: "A few sensitive auth changes require review.",
        findings: [
          { severity: "critical", category: "security", title: "Session validation changed", explanation: "Authentication behavior is changed.", filePath: "src/auth/session.ts", startLine: 42, endLine: 67, evidence: "Security-sensitive auth path detected.", suggestedFix: null, confidence: 0.99 },
          { severity: "high", category: "correctness", title: "Permission checks changed", explanation: "Authorization logic changed.", filePath: "src/permissions.ts", startLine: 11, endLine: 28, evidence: "Permission path changed.", suggestedFix: null, confidence: 0.93 },
          { severity: "low", category: "maintainability", title: "Docs updated", explanation: "Documentation changed only.", filePath: "README.md", startLine: 1, endLine: 4, evidence: "Docs-only update.", suggestedFix: null, confidence: 0.67 },
        ],
      },
    } as unknown as Parameters<typeof buildAttentionSummary>[0]);

    expect(summary.attentionLevel).toBe("HIGH ATTENTION");
    expect(summary.tiers.must_review).toBe(2);
    expect(summary.tiers.review).toBe(0);
    expect(summary.tiers.skim).toBe(1);
    expect(summary.compressionPercent).toBeGreaterThan(0);
    expect(summary.confidence).toBeGreaterThan(0.8);
  });

  it("renders the deterministic report and AI-unavailable message using the real analysis data", () => {
    const markup = renderToStaticMarkup(
      <ReportContent
        initialData={{
          pullRequest: {
            id: "pr-1",
            number: 42,
            githubRepositoryId: 123,
            title: "Auth hardening",
            body: "Auth logic change",
            repositoryOwner: "acme",
            repositoryName: "surface",
            repositoryFullName: "acme/surface",
            author: "dev",
            state: "open",
            isDraft: false,
            createdAt: "2026-08-27T00:00:00Z",
            updatedAt: "2026-08-27T00:00:00Z",
            closedAt: null,
            url: "https://example.com/pr/42",
            labels: [],
            merged: false,
            baseBranch: "main",
            headBranch: "feature/auth",
            baseSha: "base",
            headSha: "head",
            additions: 40,
            deletions: 8,
            changedFiles: 4,
          },
          changedFiles: [{ path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 3, changes: 13, patch: "@@\n+auth", previousFilename: null, isBinary: false }],
          context: {
            repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
            pullRequest: {
              id: "pr-1",
              number: 42,
              githubRepositoryId: 123,
              title: "Auth hardening",
              body: "Auth logic change",
              repositoryOwner: "acme",
              repositoryName: "surface",
              repositoryFullName: "acme/surface",
              author: "dev",
              state: "open",
              isDraft: false,
              createdAt: "2026-08-27T00:00:00Z",
              updatedAt: "2026-08-27T00:00:00Z",
              closedAt: null,
              url: "https://example.com/pr/42",
              labels: [],
              merged: false,
              baseBranch: "main",
              headBranch: "feature/auth",
              baseSha: "base",
              headSha: "head",
              additions: 40,
              deletions: 8,
              changedFiles: 4,
            },
            changedFiles: [{ path: "src/auth/session.ts", status: "modified", additions: 10, deletions: 3, changes: 13, patch: "@@\n+auth", previousFilename: null, isBinary: false, patchTruncated: false, patchOmitted: false }],
            commits: null,
            completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
          } satisfies SurfacePullRequestAnalysisInput,
          analysis: {
            pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
            repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
            provider: "google-gemini",
            model: "gemini-2.5-flash",
            analyzedAt: "2026-08-27T00:00:00Z",
            status: "completed",
            context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
            summary: "A few sensitive auth changes require review.",
            findings: [
              { severity: "critical", category: "security", title: "Session validation changed", explanation: "Authentication behavior is changed.", filePath: "src/auth/session.ts", startLine: 42, endLine: 67, evidence: "Security-sensitive auth path detected.", suggestedFix: null, confidence: 0.99 },
            ],
          },
        } as unknown as Parameters<typeof ReportContent>[0]["initialData"]}
      />,
    );

    expect(markup).toContain("Attention Surface");
    expect(markup).toContain("1 change requires human attention");
    expect(markup).toContain("MUST REVIEW");
    expect(markup).toContain("deterministic engine");
    expect(markup).toContain("source of truth");
  });
});
