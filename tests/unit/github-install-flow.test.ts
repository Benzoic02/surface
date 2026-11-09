import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  createClient: vi.fn(),
  upsertGitHubInstallation: vi.fn(),
  getGitHubAppInstallationDetails: vi.fn(),
  getGitHubAppInstallationAccessToken: vi.fn(),
  getGitHubAppInstallationRepositories: vi.fn(),
  getGitHubInstallationRecordById: vi.fn(),
  verifyGitHubRepositoryAccess: vi.fn(),
  syncInstallationRepositoryLinks: vi.fn(),
  syncRepositoryCatalog: vi.fn(),
  getBillingSnapshot: vi.fn(),
  createAdminClient: vi.fn(),
  repositoryUpdates: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("@/lib/github/installations", () => ({
  upsertGitHubInstallation: mocks.upsertGitHubInstallation,
  getGitHubAppInstallationDetails: mocks.getGitHubAppInstallationDetails,
  createGitHubAppInstallationAccessToken: mocks.getGitHubAppInstallationAccessToken,
  getGitHubAppInstallationRepositories: mocks.getGitHubAppInstallationRepositories,
  getGitHubInstallationRecordById: mocks.getGitHubInstallationRecordById,
  verifyGitHubRepositoryAccess: mocks.verifyGitHubRepositoryAccess,
  syncInstallationRepositoryLinks: mocks.syncInstallationRepositoryLinks,
}));

vi.mock("@/lib/persistence/sync", () => ({
  syncRepositoryCatalog: mocks.syncRepositoryCatalog,
}));

vi.mock("@/lib/billing/entitlements", () => ({
  getBillingSnapshot: mocks.getBillingSnapshot,
}));

describe("GitHub App installation flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_APP_NAME = "surface-ai";
    process.env.GITHUB_APP_ID = "4813446";
    process.env.GITHUB_APP_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
    mocks.createClient.mockResolvedValue({
      auth: { getUser: mocks.getUser },
    });
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1", email: "user@example.com", user_metadata: { user_name: "octocat" } } },
      error: null,
    });
    mocks.upsertGitHubInstallation.mockResolvedValue({ id: "inst-1", github_installation_id: 123, user_id: "user-1" });
    mocks.getGitHubAppInstallationDetails.mockResolvedValue({
      id: 123,
      account: { login: "octocat", id: 999, type: "User" },
      repository_selection: "selected",
      permissions: { pull_requests: "read" },
      suspended_at: null,
    });
    mocks.getGitHubAppInstallationAccessToken.mockResolvedValue({
      token: "installation-token",
      expires_at: "2099-01-01T00:00:00Z",
    });
    mocks.getGitHubAppInstallationRepositories.mockResolvedValue({ repositories: [] });
    mocks.getGitHubInstallationRecordById.mockResolvedValue(null);
    mocks.verifyGitHubRepositoryAccess.mockResolvedValue({ id: 99, full_name: "octocat/surface" });
    mocks.syncInstallationRepositoryLinks.mockResolvedValue(undefined);
    mocks.syncRepositoryCatalog.mockResolvedValue({ repositories: [], pullRequests: [] });
    mocks.getBillingSnapshot.mockResolvedValue({ plan: "free" });
    mocks.createAdminClient.mockReturnValue({
      from: () => {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn(() => query),
          not: vi.fn(() => query),
          update: vi.fn((values: unknown) => {
            mocks.repositoryUpdates(values);
            return query;
          }),
          then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
            Promise.resolve({ data: [], error: null }).then(resolve),
        };
        return query;
      },
    });
  });

  afterEach(() => {
    delete process.env.GITHUB_APP_NAME;
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    vi.unstubAllGlobals();
  });

  it("redirects to the configured GitHub App with a CSRF state cookie", async () => {
    const { GET } = await import("@/app/api/github/install/route");
    const response = await GET(new Request("http://localhost/api/github/install"));
    const location = new URL(response.headers.get("location")!);
    const setCookie = response.headers.get("set-cookie") ?? "";
    const state = location.searchParams.get("state");

    expect(response.status).toBe(302);
    expect(location.origin + location.pathname).toBe("https://github.com/apps/surface-ai/installations/new");
    expect(state).toBeTruthy();
    expect(setCookie).toContain(`surface_github_install_state=${state}`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=lax");
  });

  it("sends unauthenticated users back to sign in before starting installation", async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error("missing session") });
    const { GET } = await import("@/app/api/github/install/route");
    const response = await GET(new Request("https://surface.benzoicai.com/api/github/install"));

    expect(response.headers.get("location")).toBe("https://surface.benzoicai.com/login?reason=github_reauth");
  });

  it("does not redirect to a guessed GitHub App slug when lookup fails", async () => {
    delete process.env.GITHUB_APP_NAME;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const { GET } = await import("@/app/api/github/install/route");

    const response = await GET(new Request("https://surface.benzoicai.com/api/github/install"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "github_app_name_unavailable" });
  });

  it("verifies and persists a valid GitHub App installation callback", async () => {
    const { GET } = await import("@/app/api/github/setup/route");
    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=install&state=state-token",
      { headers: { cookie: "surface_github_install_state=state-token" } },
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=no_repositories");
    expect(mocks.upsertGitHubInstallation).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-1",
      installationId: 123,
      accountLogin: "octocat",
      status: "active",
      permissions: { pull_requests: "read" },
    }));
    expect(mocks.syncInstallationRepositoryLinks).toHaveBeenCalledWith("user-1", 123, []);
  });

  it("accepts an authenticated update callback for an owned installation and redirects to the dashboard", async () => {
    mocks.getGitHubAppInstallationRepositories.mockResolvedValue({
      repositories: [{
        id: 99,
        name: "surface",
        full_name: "octocat/surface",
        description: null,
        private: true,
        default_branch: "main",
        html_url: "https://github.com/octocat/surface",
        updated_at: "2026-11-09T00:00:00Z",
        open_issues_count: 0,
        language: "TypeScript",
        owner: { login: "octocat" },
      }],
    });
    mocks.getGitHubInstallationRecordById.mockResolvedValue({
      github_installation_id: 123,
      user_id: "user-1",
    });
    const { GET } = await import("@/app/api/github/setup/route");

    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=update",
    ));

    expect(response.headers.get("location")).toBe("http://localhost/dashboard");
    expect(mocks.upsertGitHubInstallation).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-1",
      installationId: 123,
      status: "active",
    }));
    expect(mocks.syncInstallationRepositoryLinks).toHaveBeenCalledWith("user-1", 123, [
      { id: 99, fullName: "octocat/surface" },
    ]);
    expect(mocks.verifyGitHubRepositoryAccess).toHaveBeenCalledWith({
      installationToken: "installation-token",
      repositoryId: 99,
      owner: "octocat",
      name: "surface",
    });
    expect(mocks.repositoryUpdates).toHaveBeenCalledWith(expect.objectContaining({
      is_active: true,
      github_access_status: "connected",
      github_verified_at: expect.any(String),
    }));
  });

  it("sends an update to repository verification when GitHub access cannot be verified", async () => {
    mocks.getGitHubAppInstallationRepositories.mockResolvedValue({
      repositories: [{
        id: 99,
        name: "surface",
        full_name: "octocat/surface",
        description: null,
        private: true,
        default_branch: "main",
        html_url: "https://github.com/octocat/surface",
        updated_at: "2026-11-09T00:00:00Z",
        open_issues_count: 0,
        language: "TypeScript",
        owner: { login: "octocat" },
      }],
    });
    mocks.getGitHubInstallationRecordById.mockResolvedValue({
      github_installation_id: 123,
      user_id: "user-1",
    });
    mocks.verifyGitHubRepositoryAccess.mockRejectedValue(new Error("GitHub access denied"));
    const { GET } = await import("@/app/api/github/setup/route");

    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=update",
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=verification_failed");
    expect(mocks.repositoryUpdates).not.toHaveBeenCalled();
  });

  it("uses the canonical app origin when the request host is an internal proxy address", async () => {
    const previousAppUrl = process.env.NEXT_PUBLIC_APP_URL;
    process.env.NEXT_PUBLIC_APP_URL = "https://surface.benzoicai.com";
    mocks.getGitHubAppInstallationRepositories.mockResolvedValue({
      repositories: [{
        id: 99,
        name: "surface",
        full_name: "octocat/surface",
        description: null,
        private: true,
        default_branch: "main",
        html_url: "https://github.com/octocat/surface",
        updated_at: "2026-11-09T00:00:00Z",
        open_issues_count: 0,
        language: "TypeScript",
        owner: { login: "octocat" },
      }],
    });
    mocks.getGitHubInstallationRecordById.mockResolvedValue({
      github_installation_id: 123,
      user_id: "user-1",
    });

    try {
      const { GET } = await import("@/app/api/github/setup/route");
      const response = await GET(new Request(
        "https://0.0.0.0:3000/api/github/setup?installation_id=123&setup_action=update",
      ));

      expect(response.headers.get("location")).toBe("https://surface.benzoicai.com/dashboard");
    } finally {
      if (previousAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
      else process.env.NEXT_PUBLIC_APP_URL = previousAppUrl;
    }
  });

  it("rejects an update callback for an installation owned by another user", async () => {
    mocks.getGitHubInstallationRecordById.mockResolvedValue({
      github_installation_id: 123,
      user_id: "other-user",
    });
    const { GET } = await import("@/app/api/github/setup/route");

    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=update",
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=installation_owned_by_another_user");
    expect(mocks.upsertGitHubInstallation).not.toHaveBeenCalled();
  });

  it("does not claim an unregistered installation from an update callback without state", async () => {
    const { GET } = await import("@/app/api/github/setup/route");

    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=update",
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=installation_not_registered");
    expect(mocks.upsertGitHubInstallation).not.toHaveBeenCalled();
  });

  it("rejects a callback without the installation state before looking up or persisting an installation", async () => {
    const { GET } = await import("@/app/api/github/setup/route");
    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=install&state=wrong",
      { headers: { cookie: "surface_github_install_state=state-token" } },
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=invalid_state");
    expect(mocks.getGitHubAppInstallationDetails).not.toHaveBeenCalled();
    expect(mocks.upsertGitHubInstallation).not.toHaveBeenCalled();
  });

  it("does not reassign an installation associated with another Surface user", async () => {
    mocks.getGitHubInstallationRecordById.mockResolvedValue({
      github_installation_id: 123,
      user_id: "other-user",
    });
    const { GET } = await import("@/app/api/github/setup/route");
    const response = await GET(new Request(
      "http://localhost/api/github/setup?installation_id=123&setup_action=install&state=state-token",
      { headers: { cookie: "surface_github_install_state=state-token" } },
    ));

    expect(response.headers.get("location")).toBe("http://localhost/onboarding?status=installation_owned_by_another_user");
    expect(mocks.upsertGitHubInstallation).not.toHaveBeenCalled();
  });
});
