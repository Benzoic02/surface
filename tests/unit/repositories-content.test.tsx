import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";

vi.mock("next/navigation", () => ({
  usePathname: () => "/repositories",
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("repositories content intelligence view", () => {
  it("renders repository attention and analysis state using real GitHub and persisted analysis data", () => {
    const markup = renderToStaticMarkup(
      <RepositoriesContent
        user={{ displayName: "Alex" }}
        data={{
          repositories: [
            {
              id: "repo-1",
              owner: "acme",
              name: "surface",
              fullName: "acme/surface",
              description: "Attention intelligence platform for engineering.",
              isPrivate: false,
              defaultBranch: "main",
              url: "https://github.com/acme/surface",
              updatedAt: "2026-08-31T10:00:00Z",
              openIssuesCount: 4,
              language: "TypeScript",
              contributors: [
                { login: "alex", avatarUrl: "https://avatars.githubusercontent.com/u/101?v=4" },
                { login: "mara", avatarUrl: "https://avatars.githubusercontent.com/u/102?v=4" },
              ],
            },
          ],
          pullRequests: [
            {
              id: "pr-1",
              number: 42,
              title: "Add webhook retry logic",
              repositoryOwner: "acme",
              repositoryName: "surface",
              repositoryFullName: "acme/surface",
              author: "alex",
              state: "closed",
              isDraft: false,
              createdAt: "2026-08-30T09:00:00Z",
              updatedAt: "2026-08-31T09:30:00Z",
              closedAt: null,
              url: "https://example.com/pr/42",
              labels: [],
            },
          ],
          github: { available: true, reason: "ok" },
        }}
        analysisMap={{
          "acme/surface#42": {
            pullRequest: { id: "pr-1", number: 42, repositoryFullName: "acme/surface" },
            repository: { owner: "acme", name: "surface", fullName: "acme/surface" },
            provider: "google-gemini",
            model: "gemini-2.5-flash",
            analyzedAt: "2026-08-31T09:45:00Z",
            status: "completed",
            context: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
            summary: "Payment webhook retry logic needs human review.",
            attention: {
              counts: { mustReview: 1, review: 1, skim: 1, ignore: 1 },
              items: [],
            },
            findings: [
              {
                severity: "critical",
                category: "security",
                title: "Webhook retry path needs review",
                explanation: "Duplicate work risk.",
                filePath: "src/webhooks/retries.ts",
                startLine: 20,
                endLine: 60,
                evidence: "Retry path changed.",
                suggestedFix: null,
                confidence: 0.99,
              },
            ],
          },
        }}
      />,
    );

    expect(markup).toContain("Your connected codebases");
    expect(markup).toContain("All");
    expect(markup).toContain("HIGH ATTENTION");
    expect(markup).toContain("Analyzed recently");
    expect(markup).toContain("grid-template-columns:2fr 1fr 1fr");
    expect(markup).toContain("Attention ratio: 2 low attention, 1 review, 1 must review");
    expect(markup).toContain("https://avatars.githubusercontent.com/u/101?v=4");
    expect(markup).toContain("https://avatars.githubusercontent.com/u/102?v=4");
  });
});
