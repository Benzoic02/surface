import { beforeEach, describe, expect, it, vi } from "vitest";
import { bootstrapLatestRelevantPullRequest, getLatestRelevantPullRequest } from "@/lib/reports/bootstrap";
import { githubJson } from "@/lib/github/service";
import { getRepositories } from "@/lib/repositories/service";
import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { syncRepository, syncPullRequest } from "@/lib/persistence/sync";
import { queueAnalysisForPullRequest } from "@/lib/analysis/worker";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";

vi.mock("@/lib/github/service", () => ({ githubJson: vi.fn() }));
vi.mock("@/lib/repositories/service", () => ({ getRepositories: vi.fn() }));
vi.mock("@/lib/pull-requests/service", () => ({ getPullRequest: vi.fn(), getPullRequestFiles: vi.fn() }));
vi.mock("@/lib/persistence/sync", () => ({ syncRepository: vi.fn(), syncPullRequest: vi.fn() }));
vi.mock("@/lib/analysis/worker", () => ({ queueAnalysisForPullRequest: vi.fn() }));
vi.mock("@/lib/analysis/repository", () => ({ getLatestAnalysisForPullRequest: vi.fn() }));
vi.mock("@/lib/billing/entitlements", () => ({ claimMonitoredPullRequest: vi.fn().mockResolvedValue({ ok: true }) }));

const mockedGithubJson = vi.mocked(githubJson);
const mockedRepositories = vi.mocked(getRepositories);
const mockedPullRequest = vi.mocked(getPullRequest);
const mockedPullRequestFiles = vi.mocked(getPullRequestFiles);
const mockedSyncRepository = vi.mocked(syncRepository);
const mockedSyncPullRequest = vi.mocked(syncPullRequest);
const mockedQueue = vi.mocked(queueAnalysisForPullRequest);
const mockedLatestAnalysis = vi.mocked(getLatestAnalysisForPullRequest);

const repo = (id: string, fullName: string) => {
  const [owner, name] = fullName.split("/");
  return { id, owner, name, fullName, description: null, isPrivate: true, defaultBranch: "main", url: `https://github.com/${fullName}`, updatedAt: "2026-09-01T00:00:00Z", openIssuesCount: 0, language: "TypeScript" };
};

describe("latest PR bootstrap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedLatestAnalysis.mockResolvedValue(null);
  });

  it("selects the newest open PR by creation time across installation repositories", async () => {
    mockedRepositories.mockResolvedValue([repo("1", "acme/api"), repo("2", "acme/web")] as never);
    mockedGithubJson.mockImplementation(async (_integration, url: string) => {
      if (url.includes("acme/api")) return [{ number: 4, created_at: "2026-09-02T00:00:00Z", updated_at: "2026-09-04T00:00:00Z", head: { sha: "api-head" } }];
      return [{ number: 9, created_at: "2026-09-03T00:00:00Z", updated_at: "2026-09-03T00:00:00Z", head: { sha: "web-head" } }];
    });

    await expect(getLatestRelevantPullRequest({ userId: "user-1", providerToken: "token" })).resolves.toMatchObject({ repositoryId: "2", pullNumber: 9, headSha: "web-head" });
    expect(mockedGithubJson).toHaveBeenCalledWith(expect.anything(), expect.stringContaining("state=open&sort=created&direction=desc"));
  });

  it("respects a specific repository scope", async () => {
    mockedGithubJson.mockResolvedValue([{ number: 9, created_at: "2026-09-03T00:00:00Z", updated_at: "2026-09-03T00:00:00Z" }] as never);
    await getLatestRelevantPullRequest({ userId: "user-1", providerToken: "token" }, repo("2", "acme/web") as never);
    expect(mockedRepositories).not.toHaveBeenCalled();
    expect(mockedGithubJson).toHaveBeenCalledWith(expect.anything(), expect.stringContaining("repos/acme/web/pulls"));
  });

  it("syncs and queues the exact current head through the durable worker path", async () => {
    mockedGithubJson.mockResolvedValue([{ number: 9, created_at: "2026-09-03T00:00:00Z", updated_at: "2026-09-03T00:00:00Z", head: { sha: "head-2" } }] as never);
    mockedPullRequest.mockResolvedValue({ id: "github-pr-9", number: 9, title: "Fix auth", repositoryOwner: "acme", repositoryName: "web", repositoryFullName: "acme/web", author: "dev", state: "open", isDraft: false, createdAt: "2026-09-03T00:00:00Z", updatedAt: "2026-09-03T00:00:00Z", closedAt: null, url: "https://github.com/acme/web/pull/9", labels: [], body: null, merged: false, baseBranch: "main", headBranch: "fix-auth", baseSha: "base-2", headSha: "head-2", additions: 1, deletions: 1, changedFiles: 1 } as never);
    mockedPullRequestFiles.mockResolvedValue({ files: [], pagination: { pagesFetched: 1, filesFetched: 0, truncated: false } });
    mockedSyncRepository.mockResolvedValue({ id: "repo-db-2", full_name: "acme/web" });
    mockedSyncPullRequest.mockResolvedValue({ id: "pr-db-9" });
    mockedQueue.mockResolvedValue({ id: "job-1", status: "queued" } as never);

    await bootstrapLatestRelevantPullRequest({ userId: "user-1", providerToken: "token" }, repo("2", "acme/web") as never);
    expect(mockedQueue).toHaveBeenCalledWith(expect.objectContaining({ repositoryId: "repo-db-2", pullRequestId: "pr-db-9", headSha: "head-2", triggerType: "pr_opened" }));
  });
});
