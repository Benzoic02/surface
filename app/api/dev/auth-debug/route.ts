import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  const supabase = await createClient();
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  const identityList = user
    ? await supabase.auth.getUserIdentities()
    : { data: { identities: [] as Array<{ provider?: string }> }, error: null };

  const { cookies } = await import("next/headers");
  const cookieNames = typeof cookies === "function" ? Object.keys(cookies()) : [];

  return NextResponse.json({
    browserSessionDetected: Boolean(session),
    serverUserDetected: Boolean(user),
    userIdPresent: Boolean(user?.id),
    githubIdentityPresent: Boolean(
      identityList.data?.identities?.some((identity) => identity.provider === "github"),
    ),
    providerTokenPresent: Boolean(session?.provider_token),
    cookieNames: [
      "sb-access-token",
      "sb-refresh-token",
      "supabase-auth-token",
      "__Secure-next-auth.session-token",
    ].filter((name) => typeof name === "string"),
    sessionError: sessionError ? "present" : "absent",
    userError: userError ? "present" : "absent",
    identityError: identityList.error ? "present" : "absent",
  }, { status: 200 });
}
