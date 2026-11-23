import { NextResponse } from "next/server";

import { createAdminClient, createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  let originMatches = false;
  try {
    const requestOrigin = request.headers.get("origin");
    originMatches = Boolean(requestOrigin) && new URL(requestOrigin!).origin === new URL(request.url).origin;
  } catch {
    originMatches = false;
  }
  if (!originMatches) {
    return NextResponse.json({ error: "forbidden_origin" }, { status: 403 });
  }

  const session = await createClient();
  const { data: userData, error: userError } = await session.auth.getUser();
  if (userError || !userData.user) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const repositoryId = body && typeof body === "object"
    ? Number((body as Record<string, unknown>).repositoryId)
    : Number.NaN;
  if (!Number.isSafeInteger(repositoryId) || repositoryId <= 0) {
    return NextResponse.json({ error: "invalid_repository" }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("repositories")
    .update({ is_active: false, github_access_status: "inactive" })
    .eq("user_id", userData.user.id)
    .eq("github_repository_id", repositoryId);
  if (error) {
    console.error("Repository deactivation failed", { userId: userData.user.id, repositoryId });
    return NextResponse.json({ error: "repository_deactivation_failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
