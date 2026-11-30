import { NextResponse } from "next/server";

import { createGitHubAppInstallationAccessToken, getGitHubAppInstallationRepositories } from "@/lib/github/installations";
import { getPullRequest } from "@/lib/pull-requests/service";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import { createAdminClient, createClient } from "@/lib/supabase/server";

type DiagnosticInput = { owner: string; repository: string; number: number };

function parseInput(value: unknown): DiagnosticInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.owner !== "string" || !/^[A-Za-z0-9_.-]+$/.test(input.owner) ||
    typeof input.repository !== "string" || !/^[A-Za-z0-9_.-]+$/.test(input.repository) ||
    typeof input.number !== "number" || !Number.isInteger(input.number) || input.number < 1
  ) return null;
  return { owner: input.owner, repository: input.repository, number: input.number };
}

function firstFailure(checks: Array<[string, boolean, string]>) {
  return checks.find(([, passed]) => !passed)?.[2] ?? null;
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_available_in_production" }, { status: 403 });
  }

  let input: DiagnosticInput | null = null;
  try {
    input = parseInput(await request.json());
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!input) return NextResponse.json({ error: "owner, repository, and a positive number are required" }, { status: 400 });

  const sessionClient = await createClient();
  const { data: userData } = await sessionClient.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const repositoryFullName = `${input.owner}/${input.repository}`;
  const admin = createAdminClient();
  const { data: installations } = await admin
    .from("github_installations")
    .select("id, user_id, github_installation_id, status")
    .eq("user_id", userData.user.id)
    .eq("status", "active");

  let installationId: number | null = null;
  let githubRepositoryFound = false;
  let githubPullRequestFound = false;
  let currentHeadSha: string | null = null;
  let githubError: string | null = null;
  let pullRequest: Awaited<ReturnType<typeof getPullRequest>> | null = null;

  for (const installation of installations ?? []) {
    try {
      const accessToken = await createGitHubAppInstallationAccessToken(Number(installation.github_installation_id));
      const repositories = await getGitHubAppInstallationRepositories(Number(installation.github_installation_id), accessToken.token);
      const repositoryFound = (repositories.repositories ?? []).some((item) => item.full_name === repositoryFullName);
      if (!repositoryFound) continue;
      installationId = Number(installation.github_installation_id);
      githubRepositoryFound = true;
      pullRequest = await getPullRequest(
        { userId: userData.user.id, providerToken: accessToken.token, authMode: "session" },
        input.owner,
        input.repository,
        input.number,
      );
      githubPullRequestFound = true;
      currentHeadSha = pullRequest.headSha ?? null;
      break;
    } catch (error) {
      githubError = error instanceof Error ? error.message : "GitHub App request failed";
    }
  }

  const { data: installationRow } = installationId
    ? await admin.from("github_installations").select("id, user_id, github_installation_id").eq("github_installation_id", installationId).maybeSingle()
    : { data: null };
  const { data: repositoryRow } = await admin
    .from("repositories")
    .select("id, full_name")
    .eq("user_id", userData.user.id)
    .eq("full_name", repositoryFullName)
    .maybeSingle();
  const { data: pullRequestRow } = repositoryRow
    ? await admin.from("pull_requests").select("id, head_sha, number").eq("repository_id", repositoryRow.id).eq("number", input.number).maybeSingle()
    : { data: null };
  const { data: jobRow } = pullRequestRow
    ? await admin.from("analysis_jobs").select("id, status, head_sha, attempt_count, analysis_run_id, created_at").eq("pull_request_id", pullRequestRow.id).order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const { data: runRow } = pullRequestRow
    ? await admin.from("analysis_runs").select("id, status, head_sha").eq("pull_request_id", pullRequestRow.id).eq("status", "completed").order("created_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const { data: resultRow } = runRow
    ? await admin.from("analysis_results").select("id").eq("analysis_run_id", runRow.id).maybeSingle()
    : { data: null };
  const assessment = pullRequest
    ? await getLatestAnalysisForPullRequest({ userId: userData.user.id, repositoryFullName, pullRequestNumber: input.number })
    : null;
  const { data: latestDelivery } = installationId
    ? await admin.from("github_webhook_deliveries").select("delivery_id, status, error_code, error_message, analysis_job_id, received_at, processed_at, started_at, next_attempt_at, failed_at, attempt_count, max_attempts").eq("installation_id", installationId).eq("repository_full_name", repositoryFullName).eq("pull_request_number", input.number).order("received_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };

  const checks: Array<[string, boolean, string]> = [
    ["installation", Boolean(installationRow), "installation_row_not_found"],
    ["github_repository", githubRepositoryFound, githubError ?? "github_repository_not_found_or_inaccessible"],
    ["github_pull_request", githubPullRequestFound, githubError ?? "github_pull_request_not_found"],
    ["surface_repository", Boolean(repositoryRow), "surface_repository_row_not_found"],
    ["surface_pull_request", Boolean(pullRequestRow), "surface_pull_request_row_not_found"],
    ["job", Boolean(jobRow), "analysis_job_not_found"],
    ["analysis_run", Boolean(runRow), "completed_analysis_run_not_found"],
    ["result", Boolean(resultRow), "analysis_result_not_found"],
    ["current_head", Boolean(runRow && currentHeadSha && runRow.head_sha === currentHeadSha), "analysis_result_head_is_not_current"],
    ["dashboard", Boolean(assessment), "dashboard_current_assessment_not_found"],
  ];

  return NextResponse.json({
    ok: !firstFailure(checks),
    first_failed_stage: firstFailure(checks),
    request: { owner: input.owner, repository: input.repository, number: input.number },
    github: {
      repository_found: githubRepositoryFound,
      pull_request_found: githubPullRequestFound,
      current_head_sha: currentHeadSha,
      installation_id: installationId,
    },
    surface: {
      installation_row_found: Boolean(installationRow),
      installation_user_id: installationRow?.user_id ?? null,
      repository_row_found: Boolean(repositoryRow),
      pull_request_row_found: Boolean(pullRequestRow),
      synced_head_sha: pullRequestRow?.head_sha ?? null,
    },
    analysis: {
      job_found: Boolean(jobRow),
      job_status: jobRow?.status ?? null,
      job_head_sha: jobRow?.head_sha ?? null,
      worker_attempts: jobRow?.attempt_count ?? 0,
      analysis_run_found: Boolean(runRow),
      analysis_status: runRow?.status ?? null,
      result_head_sha: runRow?.head_sha ?? null,
      result_is_current: Boolean(runRow && currentHeadSha && runRow.head_sha === currentHeadSha),
    },
    dashboard: {
      current_assessment_found: Boolean(assessment),
      assessment_status: assessment ? "completed" : null,
      attention_tier: assessment?.findings?.some((finding) => finding.severity === "critical" || finding.severity === "high") ? "must_review" : assessment ? "review" : null,
    },
    webhook: latestDelivery ? {
      delivery_id: latestDelivery.delivery_id,
      status: latestDelivery.status,
      error_code: latestDelivery.error_code,
      failure_reason: latestDelivery.error_message,
      analysis_job_id: latestDelivery.analysis_job_id,
      received_at: latestDelivery.received_at,
      started_at: latestDelivery.started_at,
      next_attempt_at: latestDelivery.next_attempt_at,
      failed_at: latestDelivery.failed_at,
      attempt_count: latestDelivery.attempt_count,
      max_attempts: latestDelivery.max_attempts,
      processed_at: latestDelivery.processed_at,
    } : null,
  });
}
