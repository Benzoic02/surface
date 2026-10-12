import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getUserMock = vi.fn();
const createClientMock = vi.fn();
const upsertGitHubInstallationMock = vi.fn();
const syncRepositoryCatalogMock = vi.fn();

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

vi.mock("@/lib/github/installations", () => ({
  upsertGitHubInstallation: upsertGitHubInstallationMock,
  getGitHubInstallationForUser: vi.fn(),
  markGitHubInstallationDeleted: vi.fn(),
}));

vi.mock("@/lib/persistence/sync", () => ({
  syncRepositoryCatalog: syncRepositoryCatalogMock,
}));

describe("GitHub App installation flow", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_APP_NAME = "surface-ai";
    process.env.GITHUB_APP_ID = "4813446";
    process.env.GITHUB_APP_PRIVATE_KEY = "-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----";
    createClientMock.mockResolvedValue({
      auth: { getUser: getUserMock },
    });
    getUserMock.mockResolvedValue({ data: { user: { id: "user-1", email: "user@example.com" } }, error: null });
    upsertGitHubInstallationMock.mockResolvedValue({ id: "inst-1", github_installation_id: 123, user_id: "user-1" });
    syncRepositoryCatalogMock.mockResolvedValue({ repositories: [], pullRequests: [] });
  });

  afterEach(() => {
    delete process.env.GITHUB_APP_NAME;
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    vi.unstubAllGlobals();
  });

  it("redirects the Connect GitHub action to the configured GitHub App installation page", async () => {
    const { GET } = await import("@/app/api/github/install/route");
    const response = await GET(new Request("http://localhost/api/github/install"));

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://github.com/apps/surface-ai/installations/new");
  });

  it("sends unauthenticated users back to sign in before starting installation", async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: new Error("missing session") });
    const { GET } = await import("@/app/api/github/install/route");

    const response = await GET(new Request("https://surface.benzoicai.com/api/github/install"));

    expect(response.headers.get("location")).toBe(
      "https://surface.benzoicai.com/login?reason=github_reauth",
    );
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
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ login: "octocat", id: 999 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({
          token: "installation-token",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ repositories: [] }),
      }));

    const { GET } = await import("@/app/api/github/setup/route");
    const response = await GET(new Request("http://localhost/api/github/setup?installation_id=123"));

    expect(response.status).toBe(302);
    expect(upsertGitHubInstallationMock).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-1",
      installationId: 123,
      accountLogin: "octocat",
      status: "active",
    }));
    expect(syncRepositoryCatalogMock).toHaveBeenCalled();
  });
});
