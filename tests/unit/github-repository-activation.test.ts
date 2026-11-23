import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  createAdminClient: vi.fn(),
  getBillingSnapshot: vi.fn(),
  createGitHubAppInstallationAccessToken: vi.fn(),
  verifyGitHubRepositoryAccess: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
  createAdminClient: mocks.createAdminClient,
}));

vi.mock("@/lib/billing/entitlements", () => ({
  getBillingSnapshot: mocks.getBillingSnapshot,
}));

vi.mock("@/lib/github/installations", () => ({
  createGitHubAppInstallationAccessToken: mocks.createGitHubAppInstallationAccessToken,
  verifyGitHubRepositoryAccess: mocks.verifyGitHubRepositoryAccess,
}));

function makeQuery(data: unknown, single: unknown = data) {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "in", "update"]) {
    query[method] = vi.fn(() => query);
  }
  query.maybeSingle = vi.fn().mockResolvedValue({ data: single, error: null });
  query.then = (resolve: (result: { data: unknown; error: null }) => unknown) =>
    Promise.resolve({ data, error: null }).then(resolve);
  return query;
}

function activationRequest(body: unknown = { repositoryId: 99 }, origin = "https://surface.example") {
  return new Request(`${origin}/api/github/activate-repository`, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("GitHub repository activation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } }, error: null }),
      },
    });
    mocks.getBillingSnapshot.mockResolvedValue({ plan: "free" });
    mocks.createGitHubAppInstallationAccessToken.mockResolvedValue({
      token: "installation-token",
      expires_at: "2099-01-01T00:00:00Z",
    });
    mocks.verifyGitHubRepositoryAccess.mockResolvedValue({ id: 99, full_name: "acme/api" });
  });

  it("rejects cross-origin requests before accessing the authenticated session", async () => {
    const { POST } = await import("@/app/api/github/activate-repository/route");
    const request = new Request("https://surface.example/api/github/activate-repository", {
      method: "POST",
      headers: { origin: "https://attacker.example", "content-type": "application/json" },
      body: JSON.stringify({ repositoryId: 99 }),
    });

    const response = await POST(request);
    expect(response.status).toBe(403);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("rejects installation scope above the Free repository entitlement", async () => {
    configureRepositoryQueries([{ github_repository_id: 99 }], [
      { github_repository_id: 99 },
      { github_repository_id: 100 },
    ]);

    const { POST } = await import("@/app/api/github/activate-repository/route");
    const response = await POST(activationRequest());

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ error: "installation_scope_exceeds_plan", limit: 1 });
    expect(mocks.createGitHubAppInstallationAccessToken).not.toHaveBeenCalled();
    expect(mocks.verifyGitHubRepositoryAccess).not.toHaveBeenCalled();
  });

  it("activates only after verifying installation scope, plan, and real GitHub access", async () => {
    configureRepositoryQueries([{ github_repository_id: 99 }], [{ github_repository_id: 99 }]);

    const { POST } = await import("@/app/api/github/activate-repository/route");
    const response = await POST(activationRequest());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, repository: "acme/api" });
    expect(mocks.createGitHubAppInstallationAccessToken).toHaveBeenCalledWith(42, [99]);
    expect(mocks.verifyGitHubRepositoryAccess).toHaveBeenCalledWith({
      installationToken: "installation-token",
      repositoryId: 99,
      owner: "acme",
      name: "api",
    });
  });

  function configureRepositoryQueries(activeLinks: unknown[], scopeLinks: unknown[]) {
    const repository = {
      id: "repo-row-1",
      github_repository_id: 99,
      owner: "acme",
      name: "api",
      full_name: "acme/api",
      is_active: false,
    };
    let repositoryQueryCount = 0;
    let installationRepositoryQueryCount = 0;
    mocks.createAdminClient.mockReturnValue({
      from: (table: string) => {
        if (table === "repositories") {
          repositoryQueryCount += 1;
          if (repositoryQueryCount === 1) return makeQuery(repository, repository) as never;
          if (repositoryQueryCount === 2) return makeQuery([], []) as never;
          return makeQuery(null, null) as never;
        }
        if (table === "github_installation_repositories") {
          installationRepositoryQueryCount += 1;
          return installationRepositoryQueryCount === 1
            ? makeQuery(activeLinks, activeLinks) as never
            : makeQuery(scopeLinks, scopeLinks) as never;
        }
        if (table === "github_installations") {
          return makeQuery([{
            github_installation_id: 42,
            permissions: { pull_requests: "read" },
          }]) as never;
        }
        return makeQuery([], []) as never;
      },
    });
  }
});
