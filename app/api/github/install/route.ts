import { NextResponse } from "next/server";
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

  if (!response.ok) return null;
  const app = await response.json() as { slug?: string; name?: string };
  return app.slug?.trim() || app.name?.trim() || null;
}

export async function GET(_request?: Request) {
  let appName: string | null = null;
  try {
    appName = await resolveGitHubAppName();
  } catch {
    appName = null;
  }

  if (!appName) {
    appName = "surface-by-benzoic-ai";
  }

  if (!appName) {
    return NextResponse.json({ error: "github_app_not_configured" }, { status: 503 });
  }

  return NextResponse.redirect(`https://github.com/apps/${appName}/installations/new`, { status: 302 });
}
