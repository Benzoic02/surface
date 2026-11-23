import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { getAuthenticatedGitHubIntegration, getAuthenticatedGitHubIntegrations } from "@/lib/github/service";
import { createGitHubAppInstallationAccessToken } from "@/lib/github/installations";
import { getBillingSnapshot } from "@/lib/billing/entitlements";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  createGitHubAppInstallationAccessToken: vi.fn(),
  getBillingSnapshot: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: mocks.createAdminClient,
  createClient: mocks.createClient,
}));

vi.mock("@/lib/github/installations", () => ({
  createGitHubAppInstallationAccessToken: mocks.createGitHubAppInstallationAccessToken,
}));

vi.mock("@/lib/billing/entitlements", () => ({
  getBillingSnapshot: mocks.getBillingSnapshot,
}));

const mockedCreateClient = vi.mocked(createClient);
const mockedCreateAdminClient = vi.mocked(createAdminClient);
const mockedCreateGitHubAppInstallationAccessToken = vi.mocked(createGitHubAppInstallationAccessToken);
const mockedBillingSnapshot = vi.mocked(getBillingSnapshot);

function queryResult(data: unknown) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "in", "not"]) {
    query[method] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn().mockResolvedValue({ data, error: null });
  query.then = (resolve: (value: { data: unknown; error: null }) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return query;
}

describe("authenticated GitHub integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
      },
    } as never);
    mockedBillingSnapshot.mockResolvedValue({ plan: "free" } as never);
    mockedCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "github_installations") {
          return queryResult([{
            github_installation_id: 42,
            github_account_login: "surface-org",
            permissions: { pull_requests: "read" },
          }]) as never;
        }
        if (table === "repositories") {
          return queryResult([{ github_repository_id: 99 }]) as never;
        }
        return queryResult([{ github_installation_id: 42, github_repository_id: 99 }]) as never;
      },
    } as never);
    mockedCreateGitHubAppInstallationAccessToken.mockResolvedValue({
      token: "installation-token",
      expires_at: "2099-01-01T00:00:00Z",
    });
  });

  it("uses the active installation token for authorized active repositories", async () => {
    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: true,
      integration: {
        userId: "user-1",
        providerToken: "installation-token",
        githubLogin: "surface-org",
        installationId: 42,
        authMode: "session",
      },
    });
    expect(mockedCreateGitHubAppInstallationAccessToken).toHaveBeenCalledWith(42);
  });

  it("returns tokens for every active installation that covers an active repository", async () => {
    mockedCreateAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "github_installations") {
          return queryResult([
            { github_installation_id: 42, github_account_login: "surface-org", permissions: { pull_requests: "read" } },
            { github_installation_id: 43, github_account_login: "another-org", permissions: { pull_requests: "write" } },
          ]) as never;
        }
        if (table === "repositories") return queryResult([{ github_repository_id: 99 }]) as never;
        return queryResult([
          { github_installation_id: 42, github_repository_id: 99 },
          { github_installation_id: 43, github_repository_id: 99 },
        ]) as never;
      },
    } as never);

    await expect(getAuthenticatedGitHubIntegrations()).resolves.toMatchObject({
      ok: true,
      integrations: [
        { userId: "user-1", installationId: 42, githubLogin: "surface-org", authMode: "session" },
        { userId: "user-1", installationId: 43, githubLogin: "another-org", authMode: "session" },
      ],
    });
    expect(mockedCreateGitHubAppInstallationAccessToken).toHaveBeenCalledTimes(2);
  });

  it("never substitutes a GitHub OAuth provider token for a missing App installation", async () => {
    mockedCreateAdminClient.mockReturnValue({
      from: () => queryResult([]) as never,
    } as never);
    mockedCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
        getSession: vi.fn().mockResolvedValue({ data: { session: { provider_token: "oauth-token" } } }),
      },
    } as never);

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: false,
      reason: "installation_missing",
    });
    expect(mockedCreateGitHubAppInstallationAccessToken).not.toHaveBeenCalled();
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

  it("does not issue an integration when the requested repository is not active", async () => {
    mockedCreateAdminClient.mockReturnValue({
      from: (table: string) => table === "github_installations"
        ? queryResult([{ github_installation_id: 42, permissions: { pull_requests: "read" } }]) as never
        : queryResult(null) as never,
    } as never);

    await expect(getAuthenticatedGitHubIntegration({
      requireInstallation: true,
      repositoryFullName: "another-owner/private-repo",
    })).resolves.toEqual({ ok: false, reason: "installation_missing" });
    expect(mockedCreateGitHubAppInstallationAccessToken).not.toHaveBeenCalled();
  });
});
