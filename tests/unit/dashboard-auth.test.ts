import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn(),
  getCurrentUser: vi.fn(),
  requireRepositoryOnboarding: vi.fn(),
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

vi.mock("@/lib/auth/require-repository-onboarding", () => ({
  requireRepositoryOnboarding: mocks.requireRepositoryOnboarding,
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

describe("dashboard authentication and data gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.redirect.mockImplementation((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    });
    mocks.getCurrentUser.mockResolvedValue({ user: { id: "user-1" } });
    mocks.requireRepositoryOnboarding.mockResolvedValue({});
  });

  it("redirects to sign-in when there is no authenticated user", async () => {
    mocks.getCurrentUser.mockResolvedValueOnce({ user: null });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.redirect).toHaveBeenCalledWith("/login");
    expect(mocks.getAuthenticatedGitHubData).not.toHaveBeenCalled();
  });

  it("redirects to sign-in when GitHub authentication has expired", async () => {
    mocks.getAuthenticatedGitHubData.mockResolvedValue({
      ok: false,
      status: 401,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: null } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?reason=github_reauth");
  });

  it("redirects to sign-in instead of showing an empty dashboard when GitHub access is missing", async () => {
    mocks.getAuthenticatedGitHubData.mockResolvedValue({
      ok: true,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: "no_token" } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(mocks.redirect).toHaveBeenCalledWith("/login?reason=github_reauth");
    expect(mocks.resolveRepositoryContext).not.toHaveBeenCalled();
  });

  it("shows a retry state rather than zeroed dashboard details when GitHub is unavailable", async () => {
    mocks.getAuthenticatedGitHubData.mockResolvedValue({
      ok: false,
      status: 500,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: "github_error" } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    const page = await DashboardPage({});

    expect(page.type).toBe("main");
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
