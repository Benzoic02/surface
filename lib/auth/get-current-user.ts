import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
  displayName: string;
  companyName: string | null;
  workRole: string | null;
  workEmail: string | null;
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

type ProfileDetails = {
  display_name: string | null;
  company_name: string | null;
  work_role: string | null;
  work_email: string | null;
};

async function getProfileDetails(supabase: Awaited<ReturnType<typeof createClient>>, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, company_name, work_role, work_email")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    if (error.code === "PGRST116") {
      return null;
    }

    return null;
  }

  return (data as ProfileDetails | null) ?? null;
}

export function normalizeUser(user: User | null | undefined, profile?: ProfileDetails | null): AuthenticatedUser | null {
  if (!user) {
    return null;
  }

  const metadata = (user.user_metadata as Record<string, unknown> | null) ?? null;
  const email = pickFirstString(user.email) ?? null;
  const username =
    getMetadataValue(user, ["user_name", "login", "preferred_username", "username"]) ??
    (email ? email.split("@")[0] : null);
  const displayName = resolveDisplayName(user, profile?.display_name) ?? username ?? (email ? email.split("@")[0] : "User");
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
    companyName: profile?.company_name ?? null,
    workRole: profile?.work_role ?? null,
    workEmail: profile?.work_email ?? null,
    username,
    avatarUrl,
    provider,
    userMetadata: metadata,
  };
}

export async function getCurrentUser() {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getUser();

    if (error || !data.user) {
      return { user: null, error };
    }

    const profile = await getProfileDetails(supabase, data.user.id);

    return { user: normalizeUser(data.user, profile), error: null };
  } catch (error) {
    return {
      user: null,
      error: error instanceof Error ? error : new Error("Unable to resolve the current user"),
    };
  }
}
