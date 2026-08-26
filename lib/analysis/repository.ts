import type { SurfacePullRequestDetails } from "@/lib/github/types";
import { createClient } from "@/lib/supabase/server";
import {
  buildFindingRecord,
} from "@/lib/analysis/storage";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";

export type PersistedAnalysisResult = {
  ok: true;
  pullRequestId: string;
  analysisId: string;
};

export async function saveAnalysisResult({
  userId,
  pullRequest,
  result,
  files,
}: {
  userId: string;
  pullRequest: SurfacePullRequestDetails;
  result: SurfaceAnalysisResult;
  files?: Array<{
    path: string;
    status: string;
    additions: number;
    deletions: number;
    changes: number;
    patch?: string | null;
    previousFilename?: string | null;
    isBinary?: boolean;
    patchAvailable?: boolean;
    patchTruncated?: boolean;
  }>;
}): Promise<PersistedAnalysisResult | { ok: false; error: string }> {
  try {
    const repository = await syncRepository(userId, {
      id: pullRequest.repositoryFullName,
      owner: pullRequest.repositoryOwner,
      name: pullRequest.repositoryName,
      fullName: pullRequest.repositoryFullName,
      description: null,
      isPrivate: false,
      defaultBranch: pullRequest.baseBranch,
      url: `https://github.com/${pullRequest.repositoryFullName}`,
      updatedAt: pullRequest.updatedAt,
      openIssuesCount: 0,
      language: null,
    });
    const persistedPullRequest = await syncPullRequest(userId, pullRequest, repository.id, files);
    const pullRequestId = persistedPullRequest.id;
    const supabase = await createClient();

    const analysisRunInsert = await supabase
      .from("analysis_runs")
      .insert([
        {
          pull_request_id: pullRequestId,
          user_id: userId,
          provider: result.provider,
          model: result.model,
          status: "completed",
          context_complete: result.context.complete,
          context_file_count: files?.length ?? 0,
          context_token_estimate: null,
          started_at: result.analyzedAt,
          completed_at: result.analyzedAt,
          failed_at: null,
          error_code: null,
          error_message_safe: null,
        },
      ])
      .select("id")
      .single();

    if (analysisRunInsert.error) {
      return { ok: false, error: analysisRunInsert.error.message };
    }

    const analysisResultInsert = await supabase
      .from("analysis_results")
      .insert([
        {
          analysis_run_id: analysisRunInsert.data.id,
          summary: result.summary,
          finding_count: result.findings.length,
          metadata: {
            provider: result.provider,
            model: result.model,
            analyzedAt: result.analyzedAt,
            context: result.context,
            repository: result.repository,
            pullRequest: result.pullRequest,
          },
        },
      ])
      .select("id")
      .single();

    if (analysisResultInsert.error) {
      return { ok: false, error: analysisResultInsert.error.message };
    }

    const findingsRows = result.findings.map((finding) => buildFindingRecord({
      analysisResultId: analysisResultInsert.data.id,
      finding,
    }));

    if (findingsRows.length > 0) {
      const findingsInsert = await supabase.from("findings").insert(findingsRows);
      if (findingsInsert.error) {
        return { ok: false, error: findingsInsert.error.message };
      }
    }

    return {
      ok: true,
      pullRequestId,
      analysisId: analysisRunInsert.data.id,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Failed to persist analysis result",
    };
  }
}

export async function getLatestAnalysisForPullRequest({
  userId,
  repositoryFullName,
  pullRequestNumber,
}: {
  userId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
}): Promise<SurfaceAnalysisResult | null> {
  const supabase = await createClient();

  const repositoryQuery = await supabase
    .from("repositories")
    .select("id")
    .eq("user_id", userId)
    .eq("full_name", repositoryFullName)
    .maybeSingle();

  if (repositoryQuery.error || !repositoryQuery.data) {
    return null;
  }

  const pullRequestQuery = await supabase
    .from("pull_requests")
    .select("id, number, repository_id")
    .eq("repository_id", repositoryQuery.data.id)
    .eq("number", pullRequestNumber)
    .maybeSingle();

  if (pullRequestQuery.error || !pullRequestQuery.data) {
    return null;
  }

  const analysisRunQuery = await supabase
    .from("analysis_runs")
    .select("id, provider, model, status, completed_at, created_at, context_complete, context_file_count")
    .eq("pull_request_id", pullRequestQuery.data.id)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (analysisRunQuery.error || !analysisRunQuery.data) {
    return null;
  }

  const resultQuery = await supabase
    .from("analysis_results")
    .select("id, summary, finding_count, metadata")
    .eq("analysis_run_id", analysisRunQuery.data.id)
    .maybeSingle();

  if (resultQuery.error || !resultQuery.data) {
    return null;
  }

  const metadata = (resultQuery.data.metadata as Record<string, unknown> | null) ?? {};
  const findingsQuery = await supabase
    .from("findings")
    .select("severity, title, description, file_path, start_line, end_line, code_context, recommendation")
    .eq("analysis_result_id", resultQuery.data.id)
    .order("created_at", { ascending: true });

  if (findingsQuery.error) {
    return null;
  }

  const findings = (findingsQuery.data ?? []).map((finding) => ({
    severity: finding.severity as "low" | "medium" | "high" | "critical",
    category: "correctness" as const,
    title: String(finding.title ?? "Review finding"),
    explanation: String(finding.description ?? "A review finding was recorded without a description."),
    filePath: String(finding.file_path ?? ""),
    startLine: typeof finding.start_line === "number" ? finding.start_line : null,
    endLine: typeof finding.end_line === "number" ? finding.end_line : null,
    evidence: String(finding.code_context ?? ""),
    suggestedFix: typeof finding.recommendation === "string" && finding.recommendation.trim().length > 0 ? finding.recommendation : null,
    confidence: 1,
  }));

  const repository = (metadata.repository as SurfaceAnalysisResult["repository"]) ?? {
    owner: repositoryFullName.split("/")[0] ?? "",
    name: repositoryFullName.split("/")[1] ?? "",
    fullName: repositoryFullName,
  };

  const pullRequest = (metadata.pullRequest as SurfaceAnalysisResult["pullRequest"]) ?? {
    id: String(pullRequestQuery.data.id),
    number: pullRequestNumber,
    repositoryFullName,
  };

  const context = (metadata.context as SurfaceAnalysisResult["context"]) ?? {
    complete: Boolean(analysisRunQuery.data.context_complete),
    filesTruncated: false,
    patchesTruncated: false,
    filesOmitted: Number(analysisRunQuery.data.context_file_count ?? 0),
  };

  return {
    pullRequest,
    repository,
    provider: typeof metadata.provider === "string" ? metadata.provider : analysisRunQuery.data.provider ?? "unknown",
    model: typeof metadata.model === "string" ? metadata.model : analysisRunQuery.data.model ?? "unknown",
    analyzedAt: typeof metadata.analyzedAt === "string" ? metadata.analyzedAt : (analysisRunQuery.data.completed_at ?? analysisRunQuery.data.created_at ?? new Date().toISOString()),
    status: "completed",
    context,
    summary: typeof resultQuery.data.summary === "string" ? resultQuery.data.summary : "",
    findings,
  };
}
