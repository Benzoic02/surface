import { NextResponse } from "next/server";

import { syncAndQueuePullRequest } from "@/lib/github/webhooks";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { claimAnalysisJob, executeAnalysisJob } from "@/lib/analysis/worker";
import { createGitHubAppInstallationAccessToken, getGitHubAppInstallationRepositories } from "@/lib/github/installations";
import { GitHubApiError } from "@/lib/github/service";
import { createAnalysisTraceId, logAnalysisEvent } from "@/lib/analysis/trace";

function parseInput(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.owner !== "string" || !/^[A-Za-z0-9_.-]+$/.test(input.owner) ||
    typeof input.repository !== "string" || !/^[A-Za-z0-9_.-]+$/.test(input.repository) ||
    typeof input.number !== "number" || !Number.isInteger(input.number) || input.number < 1
  ) return null;
  return { owner: input.owner, repository: input.repository, number: input.number };
}

export async function POST(request: Request) {
  const traceId = createAnalysisTraceId();
  let stage = "request";
  let input: ReturnType<typeof parseInput>;
  try {
    input = parseInput(await request.json());
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!input) return NextResponse.json({ error: "INVALID_REQUEST", traceId }, { status: 400 });

  try {
    stage = "authorization";
    const sessionClient = await createClient();
    const { data: userData } = await sessionClient.auth.getUser();
    if (!userData.user) return NextResponse.json({ error: "AUTHENTICATION_REQUIRED", traceId }, { status: 401 });

    const fullName = `${input.owner}/${input.repository}`;
    const admin = createAdminClient();
    const { data: installations } = await admin
      .from("github_installations")
      .select("github_installation_id")
      .eq("user_id", userData.user.id)
      .eq("status", "active");

    let installationId: number | null = null;
    for (const installation of installations ?? []) {
      const token = await createGitHubAppInstallationAccessToken(Number(installation.github_installation_id));
      const repositories = await getGitHubAppInstallationRepositories(Number(installation.github_installation_id), token.token);
      if ((repositories.repositories ?? []).some((repository) => repository.full_name === fullName)) {
        installationId = Number(installation.github_installation_id);
        break;
      }
    }

    if (!installationId) return NextResponse.json({ error: "GITHUB_PERMISSION_DENIED", traceId }, { status: 403 });

    stage = "ingestion";
    logAnalysisEvent("analysis.start", { traceId, owner: input.owner, repository: input.repository, pullNumber: input.number, stage: "ingestion" });
    const ingestion = await syncAndQueuePullRequest({
      eventType: "manual",
      action: "manual",
      installationId,
      repositoryFullName: fullName,
      repositoryOwner: input.owner,
      repositoryName: input.repository,
      pullRequestNumber: input.number,
    });
    if (!ingestion.jobId) return NextResponse.json({ error: "JOB_FAILED", traceId }, { status: 500 });
    stage = "claim";
    const claimed = await claimAnalysisJob(ingestion.jobId, userData.user.id);
    if (!claimed) return NextResponse.json({ error: "JOB_FAILED", traceId, jobId: ingestion.jobId }, { status: 500 });
    if (claimed.status === "completed") return NextResponse.json({ status: "complete", jobId: claimed.id, traceId });

    stage = "execution";
    const result = await executeAnalysisJob(claimed, { traceId });
    const safeFailureCodes: Record<string, string> = {
      JOB_CONTEXT_MISSING: "JOB_CONTEXT_MISSING",
      incomplete_context: "ANALYSIS_INCOMPLETE_CONTEXT",
      analysis_persistence_failed: "ANALYSIS_PERSISTENCE_FAILED",
      github_request_failed: "ANALYSIS_GITHUB_REQUEST_FAILED",
      pull_request_not_found: "ANALYSIS_PULL_REQUEST_NOT_FOUND",
      ANALYSIS_EXECUTION_FAILED: "ANALYSIS_EXECUTION_FAILED",
    };
    const safeError = result.ok ? null : safeFailureCodes[result.reason ?? ""] ?? "ANALYSIS_EXECUTION_FAILED";
    return NextResponse.json({
      status: result.ok ? "complete" : result.job?.status ?? "failed",
      jobId: result.job?.id ?? claimed.id,
      error: safeError,
      message: result.ok ? null : `Analysis failed: ${safeError}.`,
      traceId,
    }, { status: result.ok ? 200 : 502 });
  } catch (error) {
    const status = error instanceof GitHubApiError ? (error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502) : 502;
    const category = error instanceof GitHubApiError
      ? error.status === 401 ? "GITHUB_AUTHENTICATION_FAILED" : error.status === 403 ? "GITHUB_PERMISSION_DENIED" : error.status === 404 ? "GITHUB_PR_NOT_FOUND" : "GITHUB_CONTEXT_FAILED"
      : "INTERNAL_ERROR";
    logAnalysisEvent("analysis.failed", { traceId, owner: input.owner, repository: input.repository, pullNumber: input.number, stage, category });
    return NextResponse.json({ error: category, message: "Surface could not complete the analysis.", traceId }, { status });
  }
}
