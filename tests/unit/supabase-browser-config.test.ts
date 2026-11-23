import { afterEach, describe, expect, it, vi } from "vitest";
import { getBrowserSupabaseConfigurationError } from "@/lib/supabase/client";

describe("browser Supabase configuration", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("explains when required public Supabase settings are missing", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");

    expect(getBrowserSupabaseConfigurationError()).toContain("NEXT_PUBLIC_SUPABASE_URL");
    expect(getBrowserSupabaseConfigurationError()).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  });

  it("rejects a Supabase URL that is not a valid HTTP or HTTPS URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "not-a-url");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");

    expect(getBrowserSupabaseConfigurationError()).toBe(
      "NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP or HTTPS URL.",
    );
  });

  it("accepts a valid URL and publishable key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test-publishable-key");

    expect(getBrowserSupabaseConfigurationError()).toBeNull();
  });
});
