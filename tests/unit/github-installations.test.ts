import { beforeEach, describe, expect, it, vi } from "vitest";

import { upsertGitHubInstallation, getGitHubInstallationForUser, markGitHubInstallationDeleted } from "@/lib/github/installations";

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
    const single = vi.fn().mockResolvedValue({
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

    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({
        upsert: vi.fn(() => ({ select: vi.fn(() => ({ single })) })),
      })),
    });

    const installation = await upsertGitHubInstallation({
      userId: "user-1",
      installationId: 42,
      accountId: "99",
      accountLogin: "octocat",
      accountType: "User",
    });

    expect(installation.github_installation_id).toBe(42);
    expect(installation.status).toBe("active");
  });

  it("returns the installation for the matching user and installation ID", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({
      data: { user_id: "user-1", github_installation_id: 42, status: "active" },
      error: null,
    });

    createClientMock.mockResolvedValue({
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({ maybeSingle })),
          })),
        })),
      })),
    });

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
