import "server-only";

import { createPrivateKey } from "node:crypto";

import {
  createGitHubAppInstallationAccessToken,
  createGitHubAppJwt,
  getGitHubAppInstallationDetails,
  getGitHubAppInstallationRepositories,
  getGitHubAppWebhookConfiguration,
} from "@/lib/github/installations";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export type DiagnosticStatus = "pass" | "fail" | "warning" | "not_tested";

function present(value: string | undefined, minimumLength = 1): DiagnosticStatus {
  return value && value.trim().length >= minimumLength ? "pass" : "fail";
}

function urlStatus(value: string | undefined): DiagnosticStatus {
  if (!value) return "fail";
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.hostname === "localhost" ? "pass" : "warning";
  } catch {
    return "fail";
  }
}

export function getProductionEnvironmentDiagnostics() {
  let privateKeyStatus: DiagnosticStatus = "fail";
  if (process.env.GITHUB_APP_PRIVATE_KEY) {
    try {
      createPrivateKey(process.env.GITHUB_APP_PRIVATE_KEY);
      privateKeyStatus = "pass";
    } catch {
      privateKeyStatus = "fail";
    }
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: urlStatus(process.env.NEXT_PUBLIC_SUPABASE_URL),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: present(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 20),
    SUPABASE_SERVICE_ROLE_KEY: present(process.env.SUPABASE_SERVICE_ROLE_KEY, 20),
    GITHUB_APP_NAME: present(process.env.GITHUB_APP_NAME),
    GITHUB_APP_ID: /^\d+$/.test(process.env.GITHUB_APP_ID ?? "") ? "pass" as DiagnosticStatus : "fail" as DiagnosticStatus,
    GITHUB_APP_PRIVATE_KEY: privateKeyStatus,
    GITHUB_WEBHOOK_SECRET: present(process.env.GITHUB_WEBHOOK_SECRET, 16),
    ANALYSIS_WORKER_SECRET: present(process.env.ANALYSIS_WORKER_SECRET, 16),
    CRON_SECRET: present(process.env.CRON_SECRET, 16),
    GEMINI_API_KEY: process.env.GEMINI_API_KEY ? present(process.env.GEMINI_API_KEY, 16) : "warning" as DiagnosticStatus,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY ? present(process.env.STRIPE_SECRET_KEY, 16) : "warning" as DiagnosticStatus,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET ? present(process.env.STRIPE_WEBHOOK_SECRET, 16) : "warning" as DiagnosticStatus,
  } satisfies Record<string, DiagnosticStatus>;
}

export async function runProductionConnectivityDiagnostics(input: { userId: string; origin: string }) {
  const environment = getProductionEnvironmentDiagnostics();
  const supabaseResult: Record<string, unknown> = {
    connection: "fail" as DiagnosticStatus,
    adminClient: "fail" as DiagnosticStatus,
    authenticatedClient: "not_tested" as DiagnosticStatus,
    tables: {} as Record<string, DiagnosticStatus>,
    rls: "not_tested" as DiagnosticStatus,
  };

  let admin: ReturnType<typeof createAdminClient> | undefined;
  try {
    admin = createAdminClient();
    supabaseResult.adminClient = admin ? "pass" : "fail";
    if (admin) {
      const health = await admin.from("profiles").select("id", { head: true, count: "exact" });
      supabaseResult.connection = health.error ? "fail" : "pass";
      const authenticated = await createClient();
      const userRead = await authenticated.from("repositories").select("id").eq("user_id", input.userId).limit(1);
      supabaseResult.authenticatedClient = userRead.error ? "fail" : "pass";

      const tables = [
        "profiles",
        "repositories",
        "pull_requests",
        "pull_request_files",
        "analysis_runs",
        "analysis_results",
        "findings",
        "analysis_jobs",
        "github_installations",
        "github_webhook_deliveries",
      ];
      const tableStatuses = supabaseResult.tables as Record<string, DiagnosticStatus>;
      const adminClient = admin;
      await Promise.all(tables.map(async (table) => {
        const result = await adminClient.from(table).select("id", { head: true, count: "exact" });
        tableStatuses[table] = result.error ? "fail" : "pass";
      }));
    }
  } catch {
    supabaseResult.connection = "fail";
  }

  const github: Record<string, unknown> = {
    appAuthentication: "fail" as DiagnosticStatus,
    installation: "not_tested" as DiagnosticStatus,
    installationToken: "not_tested" as DiagnosticStatus,
    repositoryAccess: "not_tested" as DiagnosticStatus,
    pullRequestAccess: "not_tested" as DiagnosticStatus,
    changedFilesAccess: "not_tested" as DiagnosticStatus,
    configuredWebhookUrl: null,
    expectedWebhookUrl: `${input.origin}/api/github/webhook`,
  };

  try {
    createGitHubAppJwt();
    github.appAuthentication = "pass";
    const webhook = await getGitHubAppWebhookConfiguration();
    github.configuredWebhookUrl = webhook.url ?? null;

    if (admin) {
      const installationQuery = await admin
        .from("github_installations")
        .select("github_installation_id")
        .eq("user_id", input.userId)
        .eq("status", "active")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const installationId = installationQuery.data?.github_installation_id;
      if (installationId) {
        const details = await getGitHubAppInstallationDetails(Number(installationId));
        github.installation = details.id === Number(installationId) ? "pass" : "fail";
        const accessToken = await createGitHubAppInstallationAccessToken(Number(installationId));
        github.installationToken = accessToken.token ? "pass" : "fail";
        const repositories = await getGitHubAppInstallationRepositories(Number(installationId), accessToken.token);
        github.repositoryAccess = repositories.repositories ? "pass" : "fail";

        const repository = repositories.repositories?.[0];
        if (repository) {
          const pullRequestsResponse = await fetch(`https://api.github.com/repos/${repository.full_name}/pulls?state=all&per_page=1`, {
            cache: "no-store",
            headers: { Accept: "application/vnd.github+json", "User-Agent": "surface-app", Authorization: `Bearer ${accessToken.token}` },
          });
          github.pullRequestAccess = pullRequestsResponse.ok ? "pass" : "fail";
          if (pullRequestsResponse.ok) {
            const pullRequests = await pullRequestsResponse.json() as Array<{ number?: number }>;
            const number = pullRequests[0]?.number;
            if (number) {
              const filesResponse = await fetch(`https://api.github.com/repos/${repository.full_name}/pulls/${number}/files?per_page=1`, {
                cache: "no-store",
                headers: { Accept: "application/vnd.github+json", "User-Agent": "surface-app", Authorization: `Bearer ${accessToken.token}` },
              });
              github.changedFilesAccess = filesResponse.ok ? "pass" : "fail";
            }
          }
        }
      }
    }
  } catch {
    github.appAuthentication = github.appAuthentication === "pass" ? "warning" : "fail";
  }

  return {
    environment,
    supabase: supabaseResult,
    github,
    webhook: {
      endpoint: `${input.origin}/api/github/webhook`,
      signatureVerification: environment.GITHUB_WEBHOOK_SECRET === "pass" ? "pass" : "fail",
      endpointReachable: "not_tested" as DiagnosticStatus,
    },
    worker: {
      endpoint: `${input.origin}/api/dev/analysis-worker`,
      authentication: environment.ANALYSIS_WORKER_SECRET === "pass" || environment.CRON_SECRET === "pass" ? "pass" : "fail",
      scheduler: "Hostinger/external scheduler not verifiable from application runtime",
    },
  };
}