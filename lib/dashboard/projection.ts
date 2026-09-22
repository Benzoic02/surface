import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { PullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import type { SurfacePullRequest } from "@/lib/github/types";

export type DashboardAnalysisStatus = "analyzed" | "queued" | "running" | "failed" | "stale" | "not_analyzed";

export type DashboardAnalysisEntry = {
  item: SurfacePullRequest;
  analysis: SurfaceAnalysisResult | null;
  lifecycleStatus: DashboardAnalysisStatus;
  status: DashboardAnalysisStatus;
};

export type DashboardAttentionEntry = {
  item: SurfacePullRequest;
  analysis: SurfaceAnalysisResult | null;
  tone: "critical" | "warning" | "muted";
  filePath: string;
  title: string;
  explanation: string;
  decision: "must_review" | "review" | "skim" | "ignore";
};

export type DashboardProjection = {
  entries: DashboardAnalysisEntry[];
  analyzedEntries: DashboardAnalysisEntry[];
  latestAnalyzed: DashboardAnalysisEntry | null;
  needsAttention: number;
  highRiskPullRequests: number;
  metrics: {
    totalChangedLines: number;
    linesToReview: number;
    estimatedReviewTimeSavedMinutes: number;
  };
  attentionItems: DashboardAttentionEntry[];
};

export function buildDashboardAnalysisEntries(
  pullRequests: SurfacePullRequest[],
  analyses: Record<string, SurfaceAnalysisResult | null | undefined>,
  lifecycles: Record<string, PullRequestAnalysisLifecycle | string | undefined>,
): DashboardAnalysisEntry[] {
  return pullRequests.map((item) => {
    const key = `${item.repositoryFullName}#${item.number}`;
    const analysis = analyses[key] ?? null;
    const lifecycle = lifecycles[key];
    const lifecycleStatus = typeof lifecycle === "string"
      ? normalizeLifecycleStatus(lifecycle)
      : normalizeLifecycleStatus(lifecycle?.latestStatus ?? "not_analyzed");

    return {
      item,
      analysis,
      lifecycleStatus,
      status: analysis ? "analyzed" : lifecycleStatus,
    };
  });
}

export function buildDashboardProjection(entries: DashboardAnalysisEntry[]): DashboardProjection {
  const analyzedEntries = entries
    .filter((entry) => entry.status === "analyzed" && entry.analysis !== null)
    .sort((left, right) => {
      const leftTime = new Date(left.analysis?.analyzedAt ?? 0).getTime();
      const rightTime = new Date(right.analysis?.analyzedAt ?? 0).getTime();
      return rightTime - leftTime;
    });

  const latestAnalyzed = analyzedEntries[0] ?? null;
  const attentionItems = latestAnalyzed ? buildAttentionItems(latestAnalyzed) : [];
  const highRiskPullRequests = analyzedEntries.filter((entry) => isHighRiskAnalysis(entry.analysis)).length;
  const metrics = analyzedEntries.reduce(
    (totals, entry) => {
      const analysisMetrics = entry.analysis?.metrics;
      return {
        totalChangedLines: totals.totalChangedLines + (analysisMetrics?.totalChangedLines ?? 0),
        linesToReview: totals.linesToReview + (analysisMetrics?.linesToReview ?? 0),
        estimatedReviewTimeSavedMinutes: totals.estimatedReviewTimeSavedMinutes + (analysisMetrics?.estimatedReviewTimeSavedMinutes ?? 0),
      };
    },
    { totalChangedLines: 0, linesToReview: 0, estimatedReviewTimeSavedMinutes: 0 },
  );

  return {
    entries,
    analyzedEntries,
    latestAnalyzed,
    needsAttention: highRiskPullRequests,
    highRiskPullRequests,
    metrics,
    attentionItems,
  };
}

function normalizeLifecycleStatus(status: string): DashboardAnalysisStatus {
  return status === "queued" || status === "running" || status === "failed" || status === "stale"
    ? status
    : "not_analyzed";
}

function buildAttentionItems(entry: DashboardAnalysisEntry): DashboardAttentionEntry[] {
  if (!entry.analysis) return [];

  const persistedItems = entry.analysis.attention?.items;
  if (entry.analysis.attention) {
    return (persistedItems ?? []).map((unit) => ({
      item: entry.item,
      analysis: entry.analysis,
      tone: unit.decision === "must_review" || unit.decision === "review" ? "critical" : unit.decision === "skim" ? "warning" : "muted",
      filePath: unit.filePath,
      title: unit.title,
      explanation: unit.explanation,
      decision: unit.decision,
    }));
  }

  return entry.analysis.findings.map((finding) => ({
    item: entry.item,
    analysis: entry.analysis,
    tone: finding.severity === "critical" || finding.severity === "high" ? "critical" : "warning",
    filePath: finding.filePath,
    title: finding.title,
    explanation: finding.explanation,
    decision: finding.severity === "critical" || finding.severity === "high" ? "must_review" : finding.severity === "medium" ? "review" : "skim",
  }));
}

function isHighRiskAnalysis(analysis: SurfaceAnalysisResult | null): boolean {
  if (!analysis) return false;
  if (analysis.attention) return analysis.attention.counts.mustReview > 0;
  return analysis.findings.some((finding) => finding.severity === "critical" || finding.severity === "high");
}