import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
  provider: string | null;
  userMetadata: Record<string, unknown> | null;
};

function pickFirstString(value: unknown): string | null {
  if (typeof value === "string" && value.trim().length > 0) {
    return value.trim();
  }

  return null;
}

function getMetadataValue(user: Pick<User, "user_metadata">, keys: string[]) {
  const metadata = (user.user_metadata as Record<string, unknown> | null) ?? null;

  if (!metadata) {
    return null;
  }

  for (const key of keys) {
    const value = pickFirstString(metadata[key]);
    if (value) {
      return value;
    }
  }

  return null;
}

export function normalizeUser(user: User | null | undefined): AuthenticatedUser | null {
  if (!user) {
    return null;
  }

  const metadata = (user.user_metadata as Record<string, unknown> | null) ?? null;
  const email = pickFirstString(user.email) ?? null;
  const username =
    getMetadataValue(user, ["user_name", "login", "preferred_username", "username"]) ??
    (email ? email.split("@")[0] : null);
  const displayName =
    getMetadataValue(user, ["full_name", "name", "display_name", "user_name", "login"]) ??
    username ??
    (email ? email.split("@")[0] : "User");
  const avatarUrl =
    getMetadataValue(user, ["avatar_url", "picture", "avatar"]) ??
    null;
  const provider =
    pickFirstString((user.app_metadata as Record<string, unknown> | null)?.provider) ??
    "github";

  return {
    id: user.id,
    email,
    displayName,
    username,
    avatarUrl,
    provider,
    userMetadata: metadata,
  };
}

export async function getCurrentUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();

  if (error) {
    return { user: null, error };
  }

  return { user: normalizeUser(data.user), error: null };
}
