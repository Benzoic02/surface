import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getCurrentUser: vi.fn(),
  getAuthenticatedGitHubData: vi.fn(),
  resolveRepositoryContext: vi.fn(),
  getDashboardAnalysisState: vi.fn(),
  buildDashboardAnalysisEntries: vi.fn(),
  buildDashboardProjection: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

vi.mock("@/lib/auth/get-current-user", () => ({
  getCurrentUser: mocks.getCurrentUser,
}));

vi.mock("@/lib/github/catalog", () => ({
  getAuthenticatedGitHubData: mocks.getAuthenticatedGitHubData,
}));

vi.mock("@/lib/repositories/context", () => ({
  resolveRepositoryContext: mocks.resolveRepositoryContext,
}));

vi.mock("@/lib/analysis/repository", () => ({
  getDashboardAnalysisState: mocks.getDashboardAnalysisState,
}));

vi.mock("@/lib/dashboard/projection", () => ({
  buildDashboardAnalysisEntries: mocks.buildDashboardAnalysisEntries,
  buildDashboardProjection: mocks.buildDashboardProjection,
}));

vi.mock("@/components/dashboard/DashboardContent", () => ({
  default: () => null,
}));

describe("dashboard GitHub session gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    });
    mocks.getCurrentUser.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("asks the user to sign in again when GitHub authentication has expired", async () => {
    mocks.getAuthenticatedGitHubData.mockResolvedValue({
      ok: false,
      status: 401,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: null } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?reason=github_reauth");
  });

  it("asks the user to sign in again when no GitHub access token is available", async () => {
    mocks.getAuthenticatedGitHubData.mockResolvedValue({
      ok: true,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: "no_token" } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?reason=github_reauth");
    expect(mocks.resolveRepositoryContext).not.toHaveBeenCalled();
  });
});
