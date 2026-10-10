import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSessionMock = vi.hoisted(() => vi.fn());
const createClientMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase/server", () => ({
  createClient: createClientMock,
}));

describe("Supabase OAuth callback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClientMock.mockResolvedValue({
      auth: { exchangeCodeForSession: exchangeCodeForSessionMock },
    });
  });

  it("accepts a valid user session when the optional GitHub provider token is absent", async () => {
    exchangeCodeForSessionMock.mockResolvedValue({
      data: { session: { user: { id: "user-1" } } },
      error: null,
    });

    const { GET } = await import("@/app/auth/callback/route");
    const response = await GET(new Request("https://surface.benzoicai.com/auth/callback?code=auth-code"));

    expect(response.headers.get("location")).toBe("https://surface.benzoicai.com/login?connect=github");
  });
});
