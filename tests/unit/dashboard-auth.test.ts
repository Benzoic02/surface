import { beforeEach, describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() => vi.fn());
const getCurrentUserMock = vi.hoisted(() => vi.fn());
const getAuthenticatedGitHubDataMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("@/lib/auth/get-current-user", () => ({
  getCurrentUser: getCurrentUserMock,
}));

vi.mock("@/lib/auth/require-repository-onboarding", () => ({
  requireRepositoryOnboarding: vi.fn(),
}));

vi.mock("@/lib/github/catalog", () => ({
  getAuthenticatedGitHubData: getAuthenticatedGitHubDataMock,
}));

vi.mock("@/components/dashboard/DashboardContent", () => ({
  default: () => null,
}));

vi.mock("@/lib/analysis/repository", () => ({
  getDashboardAnalysisState: vi.fn(),
}));

vi.mock("@/lib/dashboard/projection", () => ({
  buildDashboardAnalysisEntries: vi.fn(),
  buildDashboardProjection: vi.fn(),
}));

vi.mock("@/lib/repositories/context", () => ({
  resolveRepositoryContext: vi.fn(),
}));

describe("dashboard authentication and data gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    redirectMock.mockImplementation((path: string) => {
      throw new Error(`NEXT_REDIRECT:${path}`);
    });
    getCurrentUserMock.mockResolvedValue({
      user: { id: "user-1" },
    });
  });

  it("redirects to sign-in when there is no authenticated user", async () => {
    getCurrentUserMock.mockResolvedValueOnce({ user: null });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
    expect(getAuthenticatedGitHubDataMock).not.toHaveBeenCalled();
  });

  it("redirects to sign-in when GitHub data reports an expired session", async () => {
    getAuthenticatedGitHubDataMock.mockResolvedValue({
      ok: false,
      status: 401,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: null } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(redirectMock).toHaveBeenCalledWith("/login?reason=github_reauth");
  });

  it("redirects to sign-in instead of showing an empty dashboard when GitHub access is missing", async () => {
    getAuthenticatedGitHubDataMock.mockResolvedValue({
      ok: true,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: "no_token" } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    await expect(DashboardPage({})).rejects.toThrow("NEXT_REDIRECT:/login?reason=github_reauth");
    expect(redirectMock).toHaveBeenCalledWith("/login?reason=github_reauth");
  });

  it("shows a retry state rather than zeroed dashboard details when GitHub is unavailable", async () => {
    getAuthenticatedGitHubDataMock.mockResolvedValue({
      ok: false,
      status: 500,
      data: { repositories: [], pullRequests: [], github: { available: false, reason: "github_error" } },
    });
    const { default: DashboardPage } = await import("@/app/dashboard/page");

    const page = await DashboardPage({});

    expect(page.type).toBe("main");
    expect(redirectMock).not.toHaveBeenCalled();
  });
});
