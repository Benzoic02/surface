import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildReviewPrompt } from "@/lib/analysis/prompt";
import { AnalysisProviderError, type SurfaceAnalysisProvider } from "@/lib/analysis/provider";
import { createGeminiProvider } from "@/lib/analysis/providers/gemini";
import { analyzePullRequest } from "@/lib/analysis/service";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

const mockedFetch = vi.fn();
vi.stubGlobal("fetch", mockedFetch);

function contextFixture(overrides: Partial<SurfacePullRequestAnalysisInput> = {}): SurfacePullRequestAnalysisInput {
  return {
    repository: { owner: "benzoic", name: "surface", fullName: "benzoic/surface" },
    pullRequest: {
      id: "pr-1",
      number: 42,
      githubRepositoryId: 123,
      title: "Protect session refresh",
      body: "Updates session handling.",
      repositoryOwner: "benzoic",
      repositoryName: "surface",
      repositoryFullName: "benzoic/surface",
      author: "octocat",
      state: "open",
      isDraft: false,
      createdAt: "2026-08-23T09:00:00Z",
      updatedAt: "2026-08-23T10:00:00Z",
      closedAt: null,
      url: "https://github.com/benzoic/surface/pull/42",
      labels: [],
      merged: false,
      baseBranch: "main",
      headBranch: "feature/session",
      baseSha: "base",
      headSha: "head",
      additions: 4,
      deletions: 1,
      changedFiles: 1,
    },
    changedFiles: [{
      path: "src/session.ts",
      status: "modified",
      additions: 4,
      deletions: 1,
      changes: 5,
      patch: "@@ -1 +1 @@\n-return old\n+return new",
      previousFilename: null,
      isBinary: false,
      patchTruncated: false,
      patchOmitted: false,
    }],
    commits: null,
    completeness: { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
    ...overrides,
  };
}

const validProviderResponse = {
  candidates: [{ content: { parts: [{ text: JSON.stringify({
    summary: "The session change needs review.",
    findings: [{
      severity: "high",
      category: "security",
      title: "Session validation can be bypassed",
      explanation: "The new branch accepts an unverified session value.",
      filePath: "src/session.ts",
      startLine: 12,
      endLine: 12,
      evidence: "The branch returns before the validation call.",
      suggestedFix: "Validate the session before returning.",
      confidence: 0.92,
    }],
  }) }] } }],
};

describe("Surface review prompt", () => {
  it("includes PR metadata, changed patches, and incomplete-context markers", () => {
    const prompt = buildReviewPrompt(contextFixture({
      completeness: { complete: false, filesTruncated: true, patchesTruncated: true, filesOmitted: 2 },
      changedFiles: [{
        ...contextFixture().changedFiles[0],
        patch: null,
        patchOmitted: true,
        patchTruncated: false,
      }],
    }));

    expect(prompt).toContain("PULL REQUEST: #42 Protect session refresh");
    expect(prompt).toContain("FILE: src/session.ts");
    expect(prompt).toContain("INCOMPLETE");
    expect(prompt).toContain("filesOmitted=2");
    expect(prompt).toContain("PATCH OMITTED");
    expect(prompt).toContain("Do not invent files");
    expect(prompt).not.toContain("GEMINI_API_KEY");
  });

  it("includes available patch content", () => {
    expect(buildReviewPrompt(contextFixture())).toContain("return old\n+return new");
  });
});

describe("Gemini analysis provider", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("maps a valid structured response into the Surface contract", async () => {
    mockedFetch.mockResolvedValue(new Response(JSON.stringify(validProviderResponse), { status: 200 }));
    const provider = createGeminiProvider({ GEMINI_API_KEY: "test-key", GEMINI_MODEL: "test-model" });

    const result = await provider.analyze(contextFixture());

    expect(result).toMatchObject({
      provider: "google-gemini",
      model: "test-model",
      pullRequest: { id: "pr-1", number: 42, repositoryFullName: "benzoic/surface" },
      findings: [{ severity: "high", category: "security", filePath: "src/session.ts" }],
      context: contextFixture().completeness,
    });
    expect(mockedFetch.mock.calls[0]?.[1]).toMatchObject({
      headers: { "x-goog-api-key": "test-key" },
    });
    expect(JSON.stringify(result)).not.toContain("test-key");
  });

  it("rejects malformed and empty provider responses", async () => {
    const provider = createGeminiProvider({ GEMINI_API_KEY: "test-key" });
    mockedFetch.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "not-json" }] } }] }), { status: 200 }));
    await expect(provider.analyze(contextFixture())).rejects.toMatchObject({ code: "malformed_output" });

    mockedFetch.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [] }), { status: 200 }));
    await expect(provider.analyze(contextFixture())).rejects.toMatchObject({ code: "empty_response" });
  });

  it("maps provider auth, rate-limit, and timeout failures", async () => {
    const provider = createGeminiProvider({ GEMINI_API_KEY: "test-key" });
    mockedFetch.mockResolvedValueOnce(new Response("", { status: 401 }));
    await expect(provider.analyze(contextFixture())).rejects.toMatchObject({ code: "provider_authentication" });

    mockedFetch.mockResolvedValueOnce(new Response("", { status: 429 }));
    await expect(provider.analyze(contextFixture())).rejects.toMatchObject({ code: "provider_rate_limit" });

    mockedFetch.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    await expect(provider.analyze(contextFixture())).rejects.toMatchObject({ code: "provider_timeout" });
  });

  it("requires server-side provider configuration", () => {
    expect(() => createGeminiProvider({})).toThrowError(new AnalysisProviderError("missing_configuration", "GEMINI_API_KEY is not configured"));
  });
});

describe("analysis service", () => {
  it("returns normalized provider results and preserves incomplete context", async () => {
    const context = contextFixture({ completeness: { complete: false, filesTruncated: false, patchesTruncated: true, filesOmitted: 1 } });
    const provider: SurfaceAnalysisProvider = {
      name: "test-provider",
      model: "test-model",
      analyze: vi.fn().mockResolvedValue({
        pullRequest: { id: "pr-1", number: 42, repositoryFullName: "benzoic/surface" },
        repository: context.repository,
        provider: "test-provider",
        model: "test-model",
        analyzedAt: "2026-08-23T10:00:00Z",
        status: "completed",
        context: context.completeness,
        summary: "Review required.",
        findings: [],
      }),
    };

    await expect(analyzePullRequest(context, provider)).resolves.toMatchObject({
      ok: true,
      analysis: { context: context.completeness, findings: [] },
    });
  });

  it("returns typed errors for missing configuration, provider failures, malformed output, and oversized input", async () => {
    const context = contextFixture();
    await expect(analyzePullRequest(context, undefined)).resolves.toMatchObject({ ok: false, error: { code: "missing_configuration" } });

    const failingProvider: SurfaceAnalysisProvider = {
      name: "test-provider",
      model: "test-model",
      analyze: vi.fn().mockRejectedValue(new AnalysisProviderError("provider_unavailable", "provider unavailable")),
    };
    await expect(analyzePullRequest(context, failingProvider)).resolves.toMatchObject({ ok: false, error: { code: "provider_unavailable" } });

    const malformedProvider: SurfaceAnalysisProvider = {
      name: "test-provider",
      model: "test-model",
      analyze: vi.fn().mockResolvedValue({ status: "completed", findings: [] }),
    } as unknown as SurfaceAnalysisProvider;
    await expect(analyzePullRequest(context, malformedProvider)).resolves.toMatchObject({ ok: false, error: { code: "malformed_output" } });

    const oversizedContext = contextFixture({ pullRequest: { ...context.pullRequest, body: "x".repeat(1_000_001) } });
    await expect(analyzePullRequest(oversizedContext, failingProvider)).resolves.toMatchObject({ ok: false, error: { code: "oversized_input" } });
  });
});