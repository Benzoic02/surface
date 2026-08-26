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

export function resolveDisplayName(user: Pick<User, "email" | "user_metadata">, profileDisplayName: string | null | undefined) {
  const metadata = (user.user_metadata as Record<string, unknown> | null) ?? null;
  const profileName = typeof profileDisplayName === "string" && profileDisplayName.trim().length > 0 ? profileDisplayName.trim() : null;
  const username =
    getMetadataValue(user, ["user_name", "login", "preferred_username", "username"]) ??
    (user.email ? user.email.split("@")[0] : null);

  return profileName ?? getMetadataValue(user, ["full_name", "name", "display_name", "user_name", "login"]) ?? username ?? "User";
}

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

async function getProfileDisplayName(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data, error } = await supabase.from("profiles").select("display_name").eq("id", userId).maybeSingle();

  if (error) {
    if (error.code === "PGRST116") {
      return null;
    }

    return null;
  }

  return data?.display_name ?? null;
}

export function normalizeUser(user: User | null | undefined, profileDisplayName?: string | null): AuthenticatedUser | null {
  if (!user) {
    return null;
  }

  const metadata = (user.user_metadata as Record<string, unknown> | null) ?? null;
  const email = pickFirstString(user.email) ?? null;
  const username =
    getMetadataValue(user, ["user_name", "login", "preferred_username", "username"]) ??
    (email ? email.split("@")[0] : null);
  const displayName = resolveDisplayName(user, profileDisplayName) ?? username ?? (email ? email.split("@")[0] : "User");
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

  if (error || !data.user) {
    return { user: null, error };
  }

  const profileDisplayName = await getProfileDisplayName(supabase, data.user.id);

  return { user: normalizeUser(data.user, profileDisplayName), error: null };
}
