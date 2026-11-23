import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  deactivateRepositoriesWithoutActiveInstallations,
  upsertGitHubInstallation,
  getGitHubInstallationForUser,
  markGitHubInstallationDeleted,
  requireGitHubRepositoryReverification,
} from "@/lib/github/installations";

const { createAdminClientMock, createClientMock } = vi.hoisted(() => ({
  createAdminClientMock: vi.fn(),
  createClientMock: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createAdminClient: createAdminClientMock,
  createClient: createClientMock,
}));

describe("GitHub installation persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("persists a user installation as an active record", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: "inst-1",
        user_id: "user-1",
        github_installation_id: 42,
        github_account_id: "99",
        github_account_login: "octocat",
        github_account_type: "User",
        status: "active",
        created_at: "2026-09-03T00:00:00Z",
        updated_at: "2026-09-03T00:00:00Z",
      },
      error: null,
    });

    const upsertQuery = {
      upsert: vi.fn(),
      select: vi.fn(),
      maybeSingle,
    };
    upsertQuery.upsert.mockReturnValue(upsertQuery);
    upsertQuery.select.mockReturnValue(upsertQuery);
    createAdminClientMock.mockReturnValue({ from: vi.fn(() => upsertQuery) } as never);

    const installation = await upsertGitHubInstallation({
      userId: "user-1",
      installationId: 42,
      accountId: "99",
      accountLogin: "octocat",
      accountType: "User",
    });

    expect(installation.github_installation_id).toBe(42);
    expect(installation.status).toBe("active");
    expect(upsertQuery.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "user-1", github_installation_id: 42 }),
      { onConflict: "github_installation_id", ignoreDuplicates: true },
    );
  });

  it("does not claim an installation ID owned by a different user", async () => {
    const upsertMaybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const upsertQuery = {
      upsert: vi.fn(),
      select: vi.fn(),
      maybeSingle: upsertMaybeSingle,
    };
    upsertQuery.upsert.mockReturnValue(upsertQuery);
    upsertQuery.select.mockReturnValue(upsertQuery);

    const ownerMaybeSingle = vi.fn().mockResolvedValue({ data: { user_id: "other-user" }, error: null });
    const ownerQuery = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: ownerMaybeSingle,
    };
    ownerQuery.select.mockReturnValue(ownerQuery);
    ownerQuery.eq.mockReturnValue(ownerQuery);
    const from = vi.fn().mockReturnValueOnce(upsertQuery).mockReturnValueOnce(ownerQuery);
    createAdminClientMock.mockReturnValue({ from } as never);

    await expect(upsertGitHubInstallation({
      userId: "user-1",
      installationId: 42,
    })).rejects.toThrow("already associated with another Surface user");
    expect(from).toHaveBeenCalledTimes(2);
  });

  it("keeps a repository active when another active installation still grants access", async () => {
    const makeQuery = (result: unknown) => {
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        in: vi.fn(),
        update: vi.fn(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      query.select.mockReturnValue(query);
      query.eq.mockReturnValue(query);
      query.in.mockReturnValue(query);
      query.update.mockReturnValue(query);
      return query;
    };
    const linksQuery = makeQuery({
      data: [{ github_installation_id: 2, github_repository_id: 7 }],
      error: null,
    });
    const activeQuery = makeQuery({
      data: [{ github_installation_id: 2 }],
      error: null,
    });
    const from = vi.fn()
      .mockReturnValueOnce(linksQuery)
      .mockReturnValueOnce(activeQuery);
    createAdminClientMock.mockReturnValue({ from } as never);

    await deactivateRepositoriesWithoutActiveInstallations("user-1", [7]);

    expect(from).toHaveBeenCalledTimes(2);
  });

  it("deactivates a repository when no active installation grants access", async () => {
    const makeQuery = (result: unknown) => {
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        in: vi.fn(),
        update: vi.fn(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      query.select.mockReturnValue(query);
      query.eq.mockReturnValue(query);
      query.in.mockReturnValue(query);
      query.update.mockReturnValue(query);
      return query;
    };
    const linksQuery = makeQuery({ data: [], error: null });
    const repositoryQuery = makeQuery({ data: null, error: null });
    const from = vi.fn()
      .mockReturnValueOnce(linksQuery)
      .mockReturnValueOnce(repositoryQuery);
    createAdminClientMock.mockReturnValue({ from } as never);

    await deactivateRepositoriesWithoutActiveInstallations("user-1", [7]);

    expect(repositoryQuery.update).toHaveBeenCalledWith({
      is_active: false,
      github_access_status: "disconnected",
    });
    expect(repositoryQuery.in).toHaveBeenCalledWith("github_repository_id", [7]);
  });

  it("requires repository re-verification after installation permissions change", async () => {
    const makeQuery = (result: unknown) => {
      const query = {
        select: vi.fn(),
        eq: vi.fn(),
        in: vi.fn(),
        update: vi.fn(),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
      };
      query.select.mockReturnValue(query);
      query.eq.mockReturnValue(query);
      query.in.mockReturnValue(query);
      query.update.mockReturnValue(query);
      return query;
    };
    const linksQuery = makeQuery({
      data: [{ github_repository_id: 7 }],
      error: null,
    });
    const repositoryQuery = makeQuery({ data: null, error: null });
    createAdminClientMock.mockReturnValue({
      from: vi.fn()
        .mockReturnValueOnce(linksQuery)
        .mockReturnValueOnce(repositoryQuery),
    } as never);

    await requireGitHubRepositoryReverification("user-1", 42);

    expect(repositoryQuery.update).toHaveBeenCalledWith({
      is_active: false,
      github_access_status: "requires_attention",
      github_verified_at: null,
    });
    expect(repositoryQuery.in).toHaveBeenCalledWith("github_repository_id", [7]);
  });

  it("returns the installation for the matching user and installation ID", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { user_id: "user-1", github_installation_id: 42, status: "active" },
      error: null,
    });

    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle })),
          })),
        })),
      })),
    } as never);

    const installation = await getGitHubInstallationForUser("user-1", 42);
    expect(installation).not.toBeNull();
    expect(installation?.github_installation_id).toBe(42);
  });

  it("marks an installation as deleted when the app is removed", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { user_id: "user-1", github_installation_id: 42, status: "deleted" },
      error: null,
    });

    createClientMock.mockResolvedValue({
      from: vi.fn(() => ({
        update: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              select: vi.fn(() => ({ maybeSingle })),
            })),
          })),
        })),
      })),
    });

    const installation = await markGitHubInstallationDeleted("user-1", 42);
    expect(installation?.status).toBe("deleted");
  });
});
