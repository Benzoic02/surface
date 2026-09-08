import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { createGitHubAppInstallationAccessToken } from "@/lib/github/installations";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

vi.mock("@/lib/github/installations", () => ({
  createGitHubAppInstallationAccessToken: vi.fn(),
}));

const mockedCreateClient = vi.mocked(createClient);
const mockedCreateGitHubAppInstallationAccessToken = vi.mocked(createGitHubAppInstallationAccessToken);

describe("authenticated GitHub integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the active GitHub App installation after the provider token is refreshed away", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { github_installation_id: 42, github_account_login: "surface-app" },
        }),
      }),
    } as never);
    mockedCreateGitHubAppInstallationAccessToken.mockResolvedValue({
      token: "installation-token",
      expires_at: "2099-01-01T00:00:00Z",
    });

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: true,
      integration: {
        userId: "user-1",
        providerToken: "installation-token",
        githubLogin: "surface-app",
      },
    });
  });

  it("accepts an authenticated session with a provider token", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: { provider_token: "test-token" } } }),
      },
    } as never);

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: true,
      integration: { userId: "user-1", providerToken: "test-token" },
    });
  });

  it("returns unauthenticated when Supabase has no user", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
      },
    } as never);

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: false,
      reason: "unauthenticated",
    });
  });

  it("returns no_token when the user has no GitHub provider token", async () => {
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      },
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({ data: null }),
      }),
    } as never);

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: false,
      reason: "no_token",
    });
  });
});