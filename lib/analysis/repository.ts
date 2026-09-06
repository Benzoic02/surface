import type { SurfacePullRequestDetails } from "@/lib/github/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  buildFindingRecord,
} from "@/lib/analysis/storage";
import type { SurfaceAnalysisFinding, SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";

function canonicalAssessmentToLegacyResult(result: SurfaceAttentionAssessment & {
  provider?: string;
  model?: string;
  analyzedAt?: string;
  status?: "completed";
  summary?: string;
  findings?: SurfaceAnalysisResult["findings"];
}): SurfaceAnalysisResult {
  const findings: SurfaceAnalysisFinding[] = (Array.isArray(result.findings) && result.findings.length > 0
    ? result.findings
    : (result.promotedChangeUnits ?? result.changeUnits ?? []).map((unit) => ({
        severity: (unit.reviewPriority === "must_review" ? "critical" : unit.reviewPriority === "review" ? "high" : unit.reviewPriority === "skim" ? "medium" : "low") as SurfaceAnalysisFinding["severity"],
        category: /auth|session|permission|security|token/i.test(unit.filePath) ? "security" : /database|migration|schema/i.test(unit.filePath) ? "data_integrity" : /api|route|dependency|shared|service/i.test(unit.filePath) ? "compatibility" : "correctness",
        title: unit.filePath,
        explanation: unit.reasons.join("; ") || "Surface identified this change as part of the promoted attention surface.",
        filePath: unit.filePath,
        startLine: unit.startLine ?? null,
        endLine: unit.endLine ?? null,
        evidence: unit.reasons.join("; ") || unit.filePath,
        suggestedFix: null,
        confidence: 0.8,
      })) as SurfaceAnalysisFinding[]);

  return {
    pullRequest: {
      id: result.pullRequest.id,
      number: result.pullRequest.number,
      repositoryFullName: result.pullRequest.repositoryFullName,
    },
    repository: {
      owner: result.repository.owner,
      name: result.repository.name,
      fullName: result.repository.fullName,
    },
    provider: result.provider ?? "surface-deterministic",
    model: result.model ?? "surface-attention-v1",
    analyzedAt: result.analyzedAt ?? new Date().toISOString(),
    status: result.status ?? "completed",
    context: result.context,
    summary: result.summary ?? result.reasoning?.summary ?? "Surface completed the deterministic attention assessment.",
    findings,
    metrics: {
      totalChangedLines: Math.max(0, result.totalAdditions + result.totalDeletions),
      linesToReview: (result.promotedChangeUnits ?? []).reduce((total, unit) => total + Math.max(0, unit.additions + unit.deletions), 0),
      estimatedReviewTimeSavedMinutes: Math.max(0, Math.round(((result.totalAdditions + result.totalDeletions) - (result.promotedChangeUnits ?? []).reduce((total, unit) => total + Math.max(0, unit.additions + unit.deletions), 0)) / 10)),
    },
  };
}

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
  useAdminDatabase,
}: {
  userId: string;
  pullRequest: SurfacePullRequestDetails;
  result: SurfaceAnalysisResult | (SurfaceAttentionAssessment & { provider?: string; model?: string; analyzedAt?: string; status?: "completed"; summary?: string; findings?: SurfaceAnalysisResult["findings"]; });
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
  useAdminDatabase?: boolean;
}): Promise<PersistedAnalysisResult | { ok: false; error: string }> {
  try {
    const normalizedResult = "pullRequest" in result && "repository" in result && "context" in result && "findings" in result ? result as SurfaceAnalysisResult : canonicalAssessmentToLegacyResult(result as SurfaceAttentionAssessment & { provider?: string; model?: string; analyzedAt?: string; status?: "completed"; summary?: string; findings?: SurfaceAnalysisResult["findings"]; });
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
    }, { useAdmin: useAdminDatabase });
    const persistedPullRequest = await syncPullRequest(userId, pullRequest, repository.id, files, { useAdmin: useAdminDatabase });
    const pullRequestId = persistedPullRequest.id;
    const supabase = useAdminDatabase ? createAdminClient() : await createClient();

    const analysisRunInsert = await supabase
      .from("analysis_runs")
      .insert([
        {
          pull_request_id: pullRequestId,
          user_id: userId,
          provider: normalizedResult.provider,
          model: normalizedResult.model,
          status: "completed",
          context_complete: normalizedResult.context.complete,
          context_file_count: files?.length ?? 0,
          context_token_estimate: null,
          started_at: normalizedResult.analyzedAt,
          completed_at: normalizedResult.analyzedAt,
          failed_at: null,
          error_code: null,
          error_message_safe: null,
          head_sha: pullRequest.headSha,
          analysis_version: "v1",
        },
      ])
      .select("id")
      .single();

    if (analysisRunInsert.error) {
      return { ok: false, error: analysisRunInsert.error.message };
    }

    const findings = normalizedResult.findings ?? [];
    const totalChangedLines = normalizedResult.metrics?.totalChangedLines ?? (files ?? []).reduce(
      (total, file) => total + Math.max(0, file.additions) + Math.max(0, file.deletions),
      0,
    );
    const findingPaths = new Set(findings.map((finding) => finding.filePath));
    const linesToReview = normalizedResult.metrics?.linesToReview ?? (files ?? [])
      .filter((file) => findingPaths.has(file.path))
      .reduce((total, file) => total + Math.max(0, file.additions) + Math.max(0, file.deletions), 0);
    const metrics = {
      totalChangedLines,
      linesToReview,
      estimatedReviewTimeSavedMinutes: normalizedResult.metrics?.estimatedReviewTimeSavedMinutes
        ?? Math.max(0, Math.round((totalChangedLines - linesToReview) / 10)),
    };

    const analysisResultInsert = await supabase
      .from("analysis_results")
      .insert([
        {
          analysis_run_id: analysisRunInsert.data.id,
          summary: normalizedResult.summary,
          finding_count: findings.length,
          metadata: {
            provider: normalizedResult.provider,
            model: normalizedResult.model,
            analyzedAt: normalizedResult.analyzedAt,
            context: normalizedResult.context,
            repository: normalizedResult.repository,
            pullRequest: normalizedResult.pullRequest,
            metrics,
          },
        },
      ])
      .select("id")
      .single();

    if (analysisResultInsert.error) {
      return { ok: false, error: analysisResultInsert.error.message };
    }

    const findingsRows = findings.map((finding) => buildFindingRecord({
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
    .select("id, number, repository_id, head_sha")
    .eq("repository_id", repositoryQuery.data.id)
    .eq("number", pullRequestNumber)
    .maybeSingle();

  if (pullRequestQuery.error || !pullRequestQuery.data) {
    return null;
  }

  const analysisRunQuery = await supabase
    .from("analysis_runs")
    .select("id, provider, model, status, completed_at, created_at, context_complete, context_file_count, head_sha")
    .eq("pull_request_id", pullRequestQuery.data.id)
    .eq("user_id", userId)
    .eq("status", "completed")
    .eq("head_sha", pullRequestQuery.data.head_sha)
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

  const metrics = metadata.metrics as SurfaceAnalysisResult["metrics"] | undefined;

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
    metrics: metrics && typeof metrics.totalChangedLines === "number" && typeof metrics.linesToReview === "number" && typeof metrics.estimatedReviewTimeSavedMinutes === "number"
      ? metrics
      : undefined,
  };
}

export type PullRequestAnalysisLifecycle = {
  latestStatus: "not_analyzed" | "queued" | "running" | "completed" | "failed" | "stale";
  latestJob: null | {
    id: string;
    status: string;
    created_at: string | null;
    started_at: string | null;
    completed_at: string | null;
    failed_at: string | null;
    stale_at: string | null;
    error_code: string | null;
    error_message_safe: string | null;
    head_sha: string | null;
    analysis_run_id: string | null;
  };
  history: Array<{
    id: string;
    status: string;
    created_at: string | null;
    started_at: string | null;
    completed_at: string | null;
    failed_at: string | null;
    stale_at: string | null;
    error_code: string | null;
    error_message_safe: string | null;
    head_sha: string | null;
    analysis_run_id: string | null;
  }>;
};

export async function getPullRequestAnalysisLifecycle({
  userId,
  repositoryFullName,
  pullRequestNumber,
}: {
  userId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
}): Promise<PullRequestAnalysisLifecycle> {
  const supabase = await createClient();

  const repositoryQuery = await supabase
    .from("repositories")
    .select("id")
    .eq("user_id", userId)
    .eq("full_name", repositoryFullName)
    .maybeSingle();

  if (repositoryQuery.error || !repositoryQuery.data) {
    return { latestStatus: "not_analyzed", latestJob: null, history: [] };
  }

  const pullRequestQuery = await supabase
    .from("pull_requests")
    .select("id")
    .eq("repository_id", repositoryQuery.data.id)
    .eq("number", pullRequestNumber)
    .maybeSingle();

  if (pullRequestQuery.error || !pullRequestQuery.data) {
    return { latestStatus: "not_analyzed", latestJob: null, history: [] };
  }

  const { data, error } = await supabase
    .from("analysis_jobs")
    .select("id,status,created_at,started_at,completed_at,failed_at,stale_at,last_error_code,last_error_safe,head_sha,analysis_run_id")
    .eq("user_id", userId)
    .eq("pull_request_id", pullRequestQuery.data.id)
    .order("created_at", { ascending: false });

  if (error || !data) {
    return { latestStatus: "not_analyzed", latestJob: null, history: [] };
  }

  const history = (data as Array<Record<string, unknown>>).map((job) => ({
    id: String(job.id ?? ""),
    status: String(job.status ?? "queued"),
    created_at: typeof job.created_at === "string" ? job.created_at : null,
    started_at: typeof job.started_at === "string" ? job.started_at : null,
    completed_at: typeof job.completed_at === "string" ? job.completed_at : null,
    failed_at: typeof job.failed_at === "string" ? job.failed_at : null,
    stale_at: typeof job.stale_at === "string" ? job.stale_at : null,
    error_code: typeof job.last_error_code === "string" ? job.last_error_code : null,
    error_message_safe: typeof job.last_error_safe === "string" ? job.last_error_safe : null,
    head_sha: typeof job.head_sha === "string" ? job.head_sha : null,
    analysis_run_id: typeof job.analysis_run_id === "string" ? job.analysis_run_id : null,
  }));

  const latest = history[0] ?? null;
  const latestStatus = latest ? (latest.status as "not_analyzed" | "queued" | "running" | "completed" | "failed" | "stale") : "not_analyzed";

  return {
    latestStatus: latestStatus === "completed" || latestStatus === "failed" || latestStatus === "queued" || latestStatus === "running" || latestStatus === "stale" ? latestStatus : "not_analyzed",
    latestJob: latest,
    history,
  };
}
