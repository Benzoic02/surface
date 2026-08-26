import { beforeEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
}));

const mockedCreateClient = vi.mocked(createClient);

describe("authenticated GitHub integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    } as never);

    await expect(getAuthenticatedGitHubIntegration()).resolves.toEqual({
      ok: false,
      reason: "no_token",
    });
  });
});