import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createGitHubAppJwt } from "@/lib/github/installations";

async function resolveGitHubAppName() {
  const configuredName = process.env.GITHUB_APP_NAME?.trim();
  if (configuredName) return configuredName;

  const response = await fetch("https://api.github.com/app", {
    cache: "no-store",
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "surface-app",
      Authorization: `Bearer ${createGitHubAppJwt()}`,
    },
  });

  if (!response.ok) {
    console.error("Unable to resolve GitHub App name", { status: response.status });
    return null;
  }
  const app = await response.json() as { slug?: string; name?: string };
  return app.slug?.trim() || app.name?.trim() || null;
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError || !userData.user) {
    return NextResponse.redirect(new URL("/login?reason=github_reauth", request.url));
  }

  let appName: string | null = null;
  try {
    appName = await resolveGitHubAppName();
  } catch (error) {
    console.error("Unable to resolve GitHub App name", {
      error: error instanceof Error ? error.message : "unknown_error",
    });
  }

  if (!appName) {
    return NextResponse.json({ error: "github_app_name_unavailable" }, { status: 503 });
  }

  return NextResponse.redirect(`https://github.com/apps/${appName}/installations/new`, { status: 302 });
}
