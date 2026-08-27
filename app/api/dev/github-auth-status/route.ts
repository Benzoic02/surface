import { NextResponse } from "next/server";
import { getAuthenticatedGitHubIntegration, getCurrentGitHubUser, githubJson } from "@/lib/github/service";

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  const integrationResult = await getAuthenticatedGitHubIntegration();

  if (!integrationResult.ok) {
    return NextResponse.json(
      {
        authenticated: false,
        username: null,
        repositoryCount: null,
        providerTokenExists: false,
        reason: integrationResult.reason,
      },
      { status: 200 },
    );
  }

  const [user, repositories] = await Promise.all([
    getCurrentGitHubUser(integrationResult.integration),
    githubJson<Array<{ id: number }>>(integrationResult.integration, "https://api.github.com/user/repos?per_page=100"),
  ]);

  return NextResponse.json(
    {
      authenticated: true,
      username: user.login,
      repositoryCount: repositories.length,
      providerTokenExists: true,
      reason: null,
    },
    { status: 200 },
  );
}
