import type { SurfaceAnalysisFinding, SurfaceAnalysisResult } from "@/lib/analysis/types";

export type AnalysisReportRow = {
  status: "completed";
  summary: string;
  findingsCount: number;
  severities: string[];
  provider: string;
  model: string;
  analyzedAt: string;
  repositoryFullName: string;
  pullRequestId: string;
  pullRequestNumber: number;
  findingFiles: string[];
  findingLocations: Array<{ filePath: string; startLine: number | null; endLine: number | null }>;
  report: Record<string, unknown>;
};

export type PullRequestRecord = {
  user_id: string;
  repository_owner: string;
  repository_name: string;
  repository_full_name: string;
  github_pr_number: number;
  title: string;
  author_login: string | null;
  branch_name: string | null;
  state: string;
  review_state: string | null;
  url: string | null;
  body: string | null;
  metadata: Record<string, unknown>;
};

export function buildAnalysisReportRecord(result: SurfaceAnalysisResult): AnalysisReportRow {
  const severities = result.findings.map((finding) => finding.severity);
  const findingFiles = result.findings.map((finding) => finding.filePath);
  const findingLocations = result.findings.map((finding) => ({
    filePath: finding.filePath,
    startLine: finding.startLine,
    endLine: finding.endLine,
  }));

  return {
    status: "completed",
    summary: result.summary,
    findingsCount: result.findings.length,
    severities,
    provider: result.provider,
    model: result.model,
    analyzedAt: result.analyzedAt,
    repositoryFullName: result.repository.fullName,
    pullRequestId: result.pullRequest.id,
    pullRequestNumber: result.pullRequest.number,
    findingFiles,
    findingLocations,
    report: {
      summary: result.summary,
      findings: result.findings,
      context: result.context,
      repository: result.repository,
      pullRequest: result.pullRequest,
      provider: result.provider,
      model: result.model,
      analyzedAt: result.analyzedAt,
    },
  };
}

export function buildPullRequestRecord(input: {
  userId: string;
  repositoryOwner: string;
  repositoryName: string;
  repositoryFullName: string;
  githubPrNumber: number;
  title: string;
  authorLogin?: string | null;
  branchName?: string | null;
  state?: string;
  reviewState?: string | null;
  url?: string | null;
  body?: string | null;
  metadata?: Record<string, unknown>;
}): PullRequestRecord {
  return {
    user_id: input.userId,
    repository_owner: input.repositoryOwner,
    repository_name: input.repositoryName,
    repository_full_name: input.repositoryFullName,
    github_pr_number: input.githubPrNumber,
    title: input.title,
    author_login: input.authorLogin ?? null,
    branch_name: input.branchName ?? null,
    state: input.state ?? "open",
    review_state: input.reviewState ?? null,
    url: input.url ?? null,
    body: input.body ?? null,
    metadata: input.metadata ?? {},
  };
}

export function buildAnalysisPayload(input: {
  userId: string;
  pullRequestId: string;
  result: SurfaceAnalysisResult;
}) {
  return {
    user_id: input.userId,
    pull_request_id: input.pullRequestId,
    status: "completed",
    report: buildAnalysisReportRecord(input.result).report,
    metadata: {
      provider: input.result.provider,
      model: input.result.model,
      analyzedAt: input.result.analyzedAt,
      repositoryFullName: input.result.repository.fullName,
      pullRequestNumber: input.result.pullRequest.number,
      findingsCount: input.result.findings.length,
      severities: input.result.findings.map((finding: SurfaceAnalysisFinding) => finding.severity),
      findingFiles: input.result.findings.map((finding: SurfaceAnalysisFinding) => finding.filePath),
      summary: input.result.summary,
    },
  };
}

export function buildFindingRecord(input: {
  analysisResultId: string;
  finding: SurfaceAnalysisFinding;
}) {
  return {
    analysis_result_id: input.analysisResultId,
    severity: input.finding.severity,
    title: input.finding.title,
    description: input.finding.explanation,
    file_path: input.finding.filePath,
    start_line: input.finding.startLine,
    end_line: input.finding.endLine,
    code_context: input.finding.evidence,
    recommendation: input.finding.suggestedFix,
  };
}

export function buildRepositoryRecord(input: {
  userId: string;
  githubRepositoryId: bigint | number;
  owner: string;
  name: string;
  fullName: string;
  description?: string | null;
  isPrivate?: boolean;
  defaultBranch?: string | null;
  htmlUrl: string;
  openPrCount?: number;
  githubUpdatedAt?: string | null;
}) {
  return {
    user_id: input.userId,
    github_repository_id: Number(input.githubRepositoryId),
    owner: input.owner,
    name: input.name,
    full_name: input.fullName,
    description: input.description ?? null,
    private: Boolean(input.isPrivate),
    default_branch: input.defaultBranch ?? null,
    html_url: input.htmlUrl,
    open_pr_count: input.openPrCount ?? 0,
    github_updated_at: input.githubUpdatedAt ?? null,
  };
}

export function buildPullRequestFileRecord(input: {
  pullRequestId: string;
  file: {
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
  };
}) {
  return {
    pull_request_id: input.pullRequestId,
    filename: input.file.path,
    previous_filename: input.file.previousFilename ?? null,
    status: input.file.status,
    additions: input.file.additions,
    deletions: input.file.deletions,
    changes: input.file.changes,
    patch: input.file.patch ?? null,
    is_binary: Boolean(input.file.isBinary),
    patch_available: input.file.patchAvailable ?? (input.file.patch !== null && input.file.patch !== undefined),
    patch_truncated: Boolean(input.file.patchTruncated),
  };
}
