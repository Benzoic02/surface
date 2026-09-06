import { NextResponse } from "next/server";

import { syncAndQueuePullRequest } from "@/lib/github/webhooks";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import { claimAnalysisJob, executeAnalysisJob } from "@/lib/analysis/worker";
import { createGitHubAppInstallationAccessToken, getGitHubAppInstallationRepositories } from "@/lib/github/installations";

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
  let input: ReturnType<typeof parseInput>;
  try {
    input = parseInput(await request.json());
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  if (!input) return NextResponse.json({ error: "owner, repository, and a positive number are required" }, { status: 400 });

  const sessionClient = await createClient();
  const { data: userData } = await sessionClient.auth.getUser();
  if (!userData.user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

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

  if (!installationId) return NextResponse.json({ error: "repository_not_accessible_by_surface_installation" }, { status: 403 });

  try {
    const ingestion = await syncAndQueuePullRequest({
      eventType: "manual",
      action: "manual",
      installationId,
      repositoryFullName: fullName,
      repositoryOwner: input.owner,
      repositoryName: input.repository,
      pullRequestNumber: input.number,
    });
    if (!ingestion.jobId) return NextResponse.json({ error: "analysis_job_not_created" }, { status: 500 });
    const claimed = await claimAnalysisJob(ingestion.jobId, userData.user.id);
    if (!claimed) return NextResponse.json({ error: "analysis_job_not_found", jobId: ingestion.jobId }, { status: 500 });
    if (claimed.status === "completed") return NextResponse.json({ status: "complete", jobId: claimed.id });

    const result = await executeAnalysisJob(claimed);
    return NextResponse.json({
      status: result.ok ? "complete" : result.job?.status ?? "failed",
      jobId: result.job?.id ?? claimed.id,
      error: result.reason ?? null,
    }, { status: result.ok ? 200 : 502 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "sync_and_analyze_failed" }, { status: 502 });
  }
}
