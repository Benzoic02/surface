import type { SurfacePullRequestDetails } from "@/lib/github/types";
import { createAdminClient, createClient } from "@/lib/supabase/server";
import {
  buildFindingRecord,
} from "@/lib/analysis/storage";
import type { SurfaceAnalysisFinding, SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import { syncPullRequest, syncRepository } from "@/lib/persistence/sync";

type PersistedAttention = NonNullable<SurfaceAnalysisResult["attention"]>;

function attentionFromAssessment(result: SurfaceAttentionAssessment & { compressedSurface?: SurfaceAttentionAssessment["compressedSurface"] }): PersistedAttention | undefined {
  if (!result.compressedSurface || !Array.isArray(result.changeUnits)) {
    return undefined;
  }

  const items = result.changeUnits.map((unit) => ({
    filePath: unit.filePath,
    decision: unit.reviewPriority,
    title: unit.reviewPriority === "must_review"
      ? "High-risk behavioral change"
      : unit.reviewPriority === "review"
        ? "Meaningful code change"
        : unit.reviewPriority === "skim"
          ? "Localized change"
          : "Low-risk change",
    explanation: unit.reasons.join("; ") || "Surface classified this change unit using the canonical attention engine.",
    startLine: unit.startLine ?? null,
    endLine: unit.endLine ?? null,
    additions: unit.additions,
    deletions: unit.deletions,
  }));

  return {
    counts: {
      mustReview: result.compressedSurface.mustReview.length,
      review: result.compressedSurface.review.length,
      skim: result.compressedSurface.skim.length,
      ignore: result.compressedSurface.ignore.length,
    },
    items,
  };
}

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
    attention: attentionFromAssessment(result),
    metrics: {
      totalChangedLines: Math.max(0, result.totalAdditions + result.totalDeletions),
      linesToReview: (result.promotedChangeUnits ?? []).reduce((total, unit) => total + Math.max(0, unit.additions + unit.deletions), 0),
      estimatedReviewTimeSavedMinutes: Math.max(0, Math.round(((result.totalAdditions + result.totalDeletions) - (result.promotedChangeUnits ?? []).reduce((total, unit) => total + Math.max(0, unit.additions + unit.deletions), 0)) / 10)),
    },
  };
}

export type PersistedAnalysisResult = {
  ok: true;
  repositoryId: string;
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
    const canonicalResult = result as SurfaceAttentionAssessment & { compressedSurface?: SurfaceAttentionAssessment["compressedSurface"] };
    const normalizedResult = "pullRequest" in result && "repository" in result && "context" in result && "findings" in result ? result as SurfaceAnalysisResult : canonicalAssessmentToLegacyResult(canonicalResult as SurfaceAttentionAssessment & { provider?: string; model?: string; analyzedAt?: string; status?: "completed"; summary?: string; findings?: SurfaceAnalysisResult["findings"]; });
    const repository = await syncRepository(userId, {
      id: String(pullRequest.githubRepositoryId),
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
            attention: normalizedResult.attention ?? attentionFromAssessment(canonicalResult),
            documentationFindings: findings
              .filter((finding) => Boolean(finding.documentationType))
              .map((finding) => ({
                filePath: finding.filePath,
                startLine: finding.startLine,
                endLine: finding.endLine,
                documentationType: finding.documentationType,
                documentationSignals: finding.documentationSignals,
                documentationEvidence: finding.documentationEvidence,
              })),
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
      repositoryId: repository.id,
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

  const documentationFindings = Array.isArray(metadata.documentationFindings) ? metadata.documentationFindings : [];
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
    ...documentationMetadataForFinding(documentationFindings, finding.file_path, finding.start_line, finding.end_line),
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
  const attentionMetadata = metadata.attention as SurfaceAnalysisResult["attention"] | undefined;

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
    attention: attentionMetadata,
    metrics: metrics && typeof metrics.totalChangedLines === "number" && typeof metrics.linesToReview === "number" && typeof metrics.estimatedReviewTimeSavedMinutes === "number"
      ? metrics
      : undefined,
  };
}

export async function getLatestAnalysesForRepositories({
  userId,
  repositoryFullNames,
}: {
  userId: string;
  repositoryFullNames: string[];
}): Promise<Record<string, SurfaceAnalysisResult>> {
  const analyses: Record<string, SurfaceAnalysisResult> = {};
  const requestedRepositories = Array.from(new Set(repositoryFullNames));
  if (requestedRepositories.length === 0) return analyses;

  const supabase = await createClient();
  const repositoriesQuery = await supabase
    .from("repositories")
    .select("id, full_name")
    .eq("user_id", userId)
    .in("full_name", requestedRepositories);

  if (repositoriesQuery.error || !repositoriesQuery.data?.length) return analyses;

  const repositoryById = new Map(repositoriesQuery.data.map((repository) => [repository.id, repository.full_name]));
  const repositoryIds = Array.from(repositoryById.keys());
  const pullRequestsQuery = await supabase
    .from("pull_requests")
    .select("id, number, repository_id, head_sha")
    .eq("user_id", userId)
    .in("repository_id", repositoryIds);

  if (pullRequestsQuery.error || !pullRequestsQuery.data?.length) return analyses;

  const pullRequests = pullRequestsQuery.data as DashboardPullRequestRow[];
  const pullRequestById = new Map(pullRequests.map((pullRequest) => [pullRequest.id, pullRequest]));
  const analysisRunsQuery = await supabase
    .from("analysis_runs")
    .select("id, pull_request_id, provider, model, completed_at, created_at, context_complete, context_file_count, head_sha")
    .eq("user_id", userId)
    .eq("status", "completed")
    .in("pull_request_id", pullRequests.map((pullRequest) => pullRequest.id))
    .order("created_at", { ascending: false });

  if (analysisRunsQuery.error || !analysisRunsQuery.data?.length) return analyses;

  const latestRunByPullRequest = new Map<string, DashboardAnalysisRunRow>();
  for (const run of analysisRunsQuery.data as DashboardAnalysisRunRow[]) {
    if (!latestRunByPullRequest.has(run.pull_request_id)) {
      latestRunByPullRequest.set(run.pull_request_id, run);
    }
  }

  const runIds = Array.from(latestRunByPullRequest.values()).map((run) => run.id);
  const resultsQuery = await supabase
    .from("analysis_results")
    .select("id, analysis_run_id, summary, metadata")
    .in("analysis_run_id", runIds);

  if (resultsQuery.error || !resultsQuery.data?.length) return analyses;

  const results = resultsQuery.data as DashboardAnalysisResultRow[];
  const resultByRunId = new Map(results.map((result) => [result.analysis_run_id, result]));
  const findingsQuery = await supabase
    .from("findings")
    .select("analysis_result_id, severity, title, description, file_path, start_line, end_line, code_context, recommendation")
    .in("analysis_result_id", results.map((result) => result.id));

  if (findingsQuery.error) return analyses;

  const findingsByResultId = new Map<string, DashboardFindingRow[]>();
  for (const finding of (findingsQuery.data ?? []) as DashboardFindingRow[]) {
    const findings = findingsByResultId.get(finding.analysis_result_id) ?? [];
    findings.push(finding);
    findingsByResultId.set(finding.analysis_result_id, findings);
  }

  for (const [pullRequestId, run] of latestRunByPullRequest) {
    const pullRequest = pullRequestById.get(pullRequestId);
    const repositoryFullName = pullRequest ? repositoryById.get(pullRequest.repository_id) : null;
    const result = resultByRunId.get(run.id);
    if (!pullRequest || !repositoryFullName || !result) continue;

    analyses[`${repositoryFullName}#${pullRequest.number}`] = buildStoredAnalysisResult({
      pullRequestId,
      repositoryFullName,
      pullRequestNumber: pullRequest.number,
      run,
      result,
      findings: findingsByResultId.get(result.id) ?? [],
    });
  }

  return analyses;
}

type DashboardPullRequestRow = {
  id: string;
  number: number;
  repository_id: string;
  head_sha: string | null;
};

type DashboardAnalysisRunRow = {
  id: string;
  pull_request_id: string;
  provider: string;
  model: string | null;
  completed_at: string | null;
  created_at: string | null;
  context_complete: boolean;
  context_file_count: number | null;
  head_sha: string | null;
};

type DashboardAnalysisResultRow = {
  id: string;
  analysis_run_id: string;
  summary: string;
  metadata: unknown;
};

type DashboardFindingRow = {
  analysis_result_id: string;
  severity: string;
  title: string;
  description: string;
  file_path: string | null;
  start_line: number | null;
  end_line: number | null;
  code_context: string | null;
  recommendation: string | null;
};

function documentationMetadataForFinding(
  entries: unknown[],
  filePath: string | null,
  startLine: number | null,
  endLine: number | null,
): Pick<SurfaceAnalysisFinding, "documentationType" | "documentationSignals" | "documentationEvidence"> {
  const entry = entries.find((candidate) => {
    if (!candidate || typeof candidate !== "object") return false;
    const value = candidate as Record<string, unknown>;
    return value.filePath === filePath && value.startLine === startLine && value.endLine === endLine;
  });
  if (!entry || typeof entry !== "object") return {};
  const value = entry as Record<string, unknown>;
  return {
    documentationType: typeof value.documentationType === "string" ? value.documentationType as SurfaceAnalysisFinding["documentationType"] : undefined,
    documentationSignals: Array.isArray(value.documentationSignals) ? value.documentationSignals.filter((signal): signal is string => typeof signal === "string") : undefined,
    documentationEvidence: Array.isArray(value.documentationEvidence) ? value.documentationEvidence.filter((item): item is string => typeof item === "string") : undefined,
  };
}

function buildStoredAnalysisResult({
  pullRequestId,
  repositoryFullName,
  pullRequestNumber,
  run,
  result,
  findings: findingRows,
}: {
  pullRequestId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
  run: DashboardAnalysisRunRow;
  result: DashboardAnalysisResultRow;
  findings: DashboardFindingRow[];
}): SurfaceAnalysisResult {
  const metadata = (result.metadata as Record<string, unknown> | null) ?? {};
  const documentationFindings = Array.isArray(metadata.documentationFindings) ? metadata.documentationFindings : [];
  const findings = findingRows.map((finding) => ({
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
    ...documentationMetadataForFinding(documentationFindings, finding.file_path, finding.start_line, finding.end_line),
  }));
  const repository = (metadata.repository as SurfaceAnalysisResult["repository"]) ?? {
    owner: repositoryFullName.split("/")[0] ?? "",
    name: repositoryFullName.split("/")[1] ?? "",
    fullName: repositoryFullName,
  };
  const pullRequest = (metadata.pullRequest as SurfaceAnalysisResult["pullRequest"]) ?? {
    id: pullRequestId,
    number: pullRequestNumber,
    repositoryFullName,
  };
  const metrics = metadata.metrics as SurfaceAnalysisResult["metrics"] | undefined;
  const attention = metadata.attention as SurfaceAnalysisResult["attention"] | undefined;

  return {
    pullRequest,
    repository,
    provider: typeof metadata.provider === "string" ? metadata.provider : run.provider,
    model: typeof metadata.model === "string" ? metadata.model : run.model ?? "unknown",
    analyzedAt: typeof metadata.analyzedAt === "string" ? metadata.analyzedAt : (run.completed_at ?? run.created_at ?? new Date().toISOString()),
    status: "completed",
    context: (metadata.context as SurfaceAnalysisResult["context"]) ?? {
      complete: Boolean(run.context_complete),
      filesTruncated: false,
      patchesTruncated: false,
      filesOmitted: Number(run.context_file_count ?? 0),
    },
    summary: typeof result.summary === "string" ? result.summary : "",
    findings,
    attention,
    metrics: metrics && typeof metrics.totalChangedLines === "number" && typeof metrics.linesToReview === "number" && typeof metrics.estimatedReviewTimeSavedMinutes === "number"
      ? metrics
      : undefined,
  };
}

export async function getDashboardAnalysisState({
  userId,
  pullRequests,
}: {
  userId: string;
  pullRequests: Array<{ repositoryFullName: string; number: number }>;
}): Promise<{
  analyses: Record<string, SurfaceAnalysisResult | null>;
  lifecycles: Record<string, string>;
}> {
  const analyses: Record<string, SurfaceAnalysisResult | null> = {};
  const lifecycles: Record<string, string> = {};
  pullRequests.forEach((pullRequest) => {
    analyses[`${pullRequest.repositoryFullName}#${pullRequest.number}`] = null;
    lifecycles[`${pullRequest.repositoryFullName}#${pullRequest.number}`] = "not_analyzed";
  });

  if (pullRequests.length === 0) return { analyses, lifecycles };

  const supabase = await createClient();
  const repositoryQuery = await supabase
    .from("repositories")
    .select("id, full_name")
    .eq("user_id", userId)
    .in("full_name", Array.from(new Set(pullRequests.map((pullRequest) => pullRequest.repositoryFullName))));
  if (repositoryQuery.error) return { analyses, lifecycles };

  const repositoryById = new Map((repositoryQuery.data ?? []).map((repository) => [repository.id, repository.full_name]));
  const repositoryIds = Array.from(repositoryById.keys());
  if (repositoryIds.length === 0) return { analyses, lifecycles };

  const persistedPullRequestsQuery = await supabase
    .from("pull_requests")
    .select("id, number, repository_id, head_sha")
    .eq("user_id", userId)
    .in("repository_id", repositoryIds);

  if (persistedPullRequestsQuery.error) return { analyses, lifecycles };

  const requestedKeys = new Set(pullRequests.map((pullRequest) => `${pullRequest.repositoryFullName}#${pullRequest.number}`));
  const persistedPullRequests = ((persistedPullRequestsQuery.data ?? []) as DashboardPullRequestRow[])
    .filter((pullRequest) => {
      const repositoryFullName = repositoryById.get(pullRequest.repository_id);
      return repositoryFullName ? requestedKeys.has(`${repositoryFullName}#${pullRequest.number}`) : false;
    });
  const pullRequestById = new Map(persistedPullRequests.map((pullRequest) => [pullRequest.id, pullRequest]));
  const pullRequestIds = persistedPullRequests.map((pullRequest) => pullRequest.id);
  if (pullRequestIds.length === 0) return { analyses, lifecycles };

  const [analysisRunsQuery, jobsQuery] = await Promise.all([
    supabase
      .from("analysis_runs")
      .select("id, pull_request_id, provider, model, completed_at, created_at, context_complete, context_file_count, head_sha")
      .eq("user_id", userId)
      .eq("status", "completed")
      .in("pull_request_id", pullRequestIds)
      .order("created_at", { ascending: false }),
    supabase
      .from("analysis_jobs")
      .select("id, pull_request_id, status, created_at")
      .eq("user_id", userId)
      .in("pull_request_id", pullRequestIds)
      .order("created_at", { ascending: false }),
  ]);

  const latestCurrentRunByPullRequest = new Map<string, DashboardAnalysisRunRow>();
  if (!analysisRunsQuery.error) {
    for (const run of (analysisRunsQuery.data ?? []) as DashboardAnalysisRunRow[]) {
      const pullRequest = pullRequestById.get(run.pull_request_id);
      if (!pullRequest || !pullRequest.head_sha || run.head_sha !== pullRequest.head_sha || latestCurrentRunByPullRequest.has(run.pull_request_id)) continue;
      latestCurrentRunByPullRequest.set(run.pull_request_id, run);
    }
  }

  if (!jobsQuery.error) {
    const seen = new Set<string>();
    for (const job of (jobsQuery.data ?? []) as Array<{ pull_request_id: string; status: string }>) {
      if (seen.has(job.pull_request_id)) continue;
      seen.add(job.pull_request_id);
      const pullRequest = pullRequestById.get(job.pull_request_id);
      if (pullRequest) {
        const repositoryFullName = repositoryById.get(pullRequest.repository_id);
        if (repositoryFullName) lifecycles[`${repositoryFullName}#${pullRequest.number}`] = job.status;
      }
    }
  }

  const runIds = Array.from(latestCurrentRunByPullRequest.values()).map((run) => run.id);
  if (runIds.length === 0) return { analyses, lifecycles };
  const resultsQuery = await supabase
    .from("analysis_results")
    .select("id, analysis_run_id, summary, metadata")
    .in("analysis_run_id", runIds);
  if (resultsQuery.error) return { analyses, lifecycles };

  const results = (resultsQuery.data ?? []) as DashboardAnalysisResultRow[];
  const resultByRunId = new Map(results.map((result) => [result.analysis_run_id, result]));
  const resultIds = results.map((result) => result.id);
  const findingsQuery = resultIds.length > 0
    ? await supabase
      .from("findings")
      .select("analysis_result_id, severity, title, description, file_path, start_line, end_line, code_context, recommendation")
      .in("analysis_result_id", resultIds)
    : { data: [], error: null };
  if (findingsQuery.error) return { analyses, lifecycles };

  const findingsByResultId = new Map<string, DashboardFindingRow[]>();
  for (const finding of (findingsQuery.data ?? []) as DashboardFindingRow[]) {
    const findings = findingsByResultId.get(finding.analysis_result_id) ?? [];
    findings.push(finding);
    findingsByResultId.set(finding.analysis_result_id, findings);
  }

  for (const [pullRequestId, run] of latestCurrentRunByPullRequest) {
    const pullRequest = pullRequestById.get(pullRequestId);
    const result = resultByRunId.get(run.id);
    if (!pullRequest || !result) continue;
    const repositoryFullName = repositoryById.get(pullRequest.repository_id);
    if (!repositoryFullName) continue;
    const key = `${repositoryFullName}#${pullRequest.number}`;
    analyses[key] = buildStoredAnalysisResult({
      pullRequestId,
      repositoryFullName,
      pullRequestNumber: pullRequest.number,
      run,
      result,
      findings: findingsByResultId.get(result.id) ?? [],
    });
  }

  return { analyses, lifecycles };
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
