import { describe, expect, it, vi } from "vitest";

const redirectMock = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

describe("home route", () => {
  it("redirects to login without waiting for remote user or profile lookups", async () => {
    const { default: HomePage } = await import("@/app/page");

    HomePage();

    expect(redirectMock).toHaveBeenCalledWith("/login");
  });
});
