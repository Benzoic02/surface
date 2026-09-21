import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { createGitHubAppInstallationAccessToken, getGitHubAppInstallationRepositories } from "@/lib/github/installations";
import { getPullRequest } from "@/lib/pull-requests/service";
import type { AuthenticatedGitHubIntegration } from "@/lib/github/service";
import { analyzePullRequestIntelligence } from "@/lib/analysis/pipeline";

function configured(value: string | undefined) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function GET(request: Request) {
  const sessionClient = await createClient();
  const { data: userData } = await sessionClient.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: "AUTHENTICATION_REQUIRED" }, { status: 401 });

  const url = new URL(request.url);
  const owner = url.searchParams.get("owner");
  const repository = url.searchParams.get("repository");
  const number = Number(url.searchParams.get("number"));
  const hasPullRequestTarget = Boolean(owner && repository && Number.isInteger(number) && number > 0);
  const appConfigured = configured(process.env.GITHUB_APP_ID);
  const privateKeyConfigured = configured(process.env.GITHUB_APP_PRIVATE_KEY);
  const result = {
    github: {
      appConfigured,
      privateKeyConfigured,
      installationRowFound: false,
      installationResolved: false,
      installationTokenCreation: false,
      installationTokenError: false,
      repositoryAccess: false,
      pullRequestAccess: false,
    },
    supabase: {
      urlConfigured: configured(process.env.NEXT_PUBLIC_SUPABASE_URL),
      adminConfigured: configured(process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY),
      databaseReachable: false,
    },
    gemini: {
      configured: configured(process.env.GEMINI_API_KEY),
      modelConfigured: configured(process.env.GEMINI_MODEL) || true,
    },
    analysis: {
      canonicalPipelineAvailable: typeof analyzePullRequestIntelligence === "function",
    },
  };

  try {
    const admin = createAdminClient();
    const databaseCheck = await admin.from("github_installations").select("id").eq("user_id", userData.user.id).limit(1);
    result.supabase.databaseReachable = !databaseCheck.error;
    const installation = await admin
      .from("github_installations")
      .select("github_installation_id")
      .eq("user_id", userData.user.id)
      .eq("status", "active")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (installation.error) return NextResponse.json({ ...result, github: { ...result.github, installationLookupError: true } });

    const installationId = installation.data?.github_installation_id;
    result.github.installationRowFound = typeof installationId === "number";
    result.github.installationResolved = typeof installationId === "number" && appConfigured && privateKeyConfigured;
    if (!result.github.installationResolved) return NextResponse.json(result);

    let accessToken;
    try {
      accessToken = await createGitHubAppInstallationAccessToken(installationId);
    } catch {
      result.github.installationTokenError = true;
      return NextResponse.json(result);
    }
    result.github.installationTokenCreation = configured(accessToken.token);
    if (!result.github.installationTokenCreation) return NextResponse.json(result);

    const repositories = await getGitHubAppInstallationRepositories(installationId, accessToken.token);
    const target = hasPullRequestTarget ? `${owner}/${repository}` : null;
    result.github.repositoryAccess = target
      ? (repositories.repositories ?? []).some((item) => item.full_name === target)
      : (repositories.repositories ?? []).length > 0;

    if (result.github.repositoryAccess && hasPullRequestTarget) {
      const integration: AuthenticatedGitHubIntegration = { userId: userData.user.id, providerToken: accessToken.token, authMode: "session" };
      await getPullRequest(integration, owner!, repository!, number);
      result.github.pullRequestAccess = true;
    }
  } catch {
    // Diagnostics intentionally expose only boolean health signals.
  }

  return NextResponse.json(result);
}
