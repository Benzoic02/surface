import { describe, expect, it } from "vitest";
import { resolveDisplayName } from "@/lib/auth/get-current-user";

describe("display name resolution", () => {
  it("prefers the persisted Surface profile name over the GitHub login", () => {
    const user = {
      id: "user-123",
      email: "octocat@example.com",
      user_metadata: {
        name: "octocat",
        login: "octocat",
      },
    } as {
      id: string;
      email: string;
      user_metadata: Record<string, string>;
    };

    expect(resolveDisplayName(user, "Benzoic")).toBe("Benzoic");
  });

  it("falls back to the GitHub metadata when no Surface profile exists", () => {
    const user = {
      id: "user-456",
      email: "octocat@example.com",
      user_metadata: {
        name: "octocat",
        login: "octocat",
      },
    } as {
      id: string;
      email: string;
      user_metadata: Record<string, string>;
    };

    expect(resolveDisplayName(user, null)).toBe("octocat");
  });
});
