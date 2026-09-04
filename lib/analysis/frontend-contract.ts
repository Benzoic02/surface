import type { SurfaceAnalysisFinding, SurfaceAnalysisResult } from "@/lib/analysis/types";

export type FrontendAnalysisStatus =
  | "not_analyzed"
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "stale";

export type FrontendAttentionPriority = "must_review" | "review" | "skim" | "ignore";

export type FrontendEvidence = {
  category: string;
  signal: string;
  direction: "positive" | "negative" | "neutral";
  strength: "low" | "medium" | "high";
  confidence: number;
  explanation: string;
  target: string;
};

export type FrontendAssessmentView = {
  status: FrontendAnalysisStatus;
  analyzedAt: string | null;
  analysisVersion: string | null;
  runId: string | null;
  headSha: string | null;
  current: boolean;
  stale: boolean;
  overallScore: number;
  priority: FrontendAttentionPriority;
  reviewDecision: FrontendAttentionPriority;
  confidence: number;
  confidenceLabel: string;
  summary: string;
  primaryDriver: string | null;
  evidence: FrontendEvidence[];
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  validationState: "passed" | "failed" | "pending" | "not_available" | "unknown";
  compressedSurface: {
    mustReview: number;
    review: number;
    skim: number;
    ignore: number;
  };
  promotedFiles: Array<{
    filePath: string;
    decision: FrontendAttentionPriority;
    severity: SurfaceAnalysisFinding["severity"] | null;
    explanation: string;
  }>;
};

function severityWeight(severity: SurfaceAnalysisFinding["severity"]): number {
  switch (severity) {
    case "critical":
      return 100;
    case "high":
      return 82;
    case "medium":
      return 60;
    case "low":
      return 35;
    default:
      return 0;
  }
}

function toPriority(value: SurfaceAnalysisFinding["severity"] | string | null | undefined): FrontendAttentionPriority {
  if (value === "critical" || value === "high") return "must_review";
  if (value === "medium") return "review";
  if (value === "low") return "skim";
  return "ignore";
}

function buildConfidenceLabel(score: number): string {
  if (score >= 0.8) return "High confidence";
  if (score >= 0.6) return "Moderate confidence";
  if (score >= 0.4) return "Low confidence";
  return "Very low confidence";
}

function summarizeFinding(finding: SurfaceAnalysisResult["findings"][number]): FrontendEvidence {
  const strength = finding.severity === "critical" || finding.severity === "high" ? "high" : finding.severity === "medium" ? "medium" : "low";
  return {
    category: finding.category,
    signal: finding.title,
    direction: "negative",
    strength,
    confidence: Math.min(1, Math.max(0, Number(finding.confidence ?? 0.5))),
    explanation: finding.explanation,
    target: finding.filePath,
  };
}

export function buildAssessmentView(
  analysis: SurfaceAnalysisResult | null | undefined,
  job: { status?: FrontendAnalysisStatus; analyzedAt?: string | null; id?: string | null; headSha?: string | null; stale?: boolean; current?: boolean } = {},
): FrontendAssessmentView {
  const jobStatus = job.status ?? "not_analyzed";

  if (!analysis) {
    const lifecycleSummary: Record<FrontendAnalysisStatus, string> = {
      not_analyzed: "This pull request has not been analyzed yet.",
      queued: "This pull request is queued for analysis and should begin shortly.",
      running: "Surface is analyzing this pull request right now.",
      completed: "Surface completed this analysis and is ready for review.",
      failed: "The last analysis attempt failed, so this review surface is not reliable yet.",
      stale: "This analysis is stale because the pull request changed after it was analyzed.",
    };

    return {
      status: jobStatus,
      analyzedAt: job.analyzedAt ?? null,
      analysisVersion: null,
      runId: job.id ?? null,
      headSha: job.headSha ?? null,
      current: job.current ?? (jobStatus !== "stale" && jobStatus !== "failed"),
      stale: Boolean(job.stale) || jobStatus === "stale",
      overallScore: 0,
      priority: "ignore",
      reviewDecision: "ignore",
      confidence: 0,
      confidenceLabel: jobStatus === "running" ? "Analyzing" : jobStatus === "queued" ? "Queued" : jobStatus === "failed" ? "Failed" : jobStatus === "stale" ? "Stale" : "No analysis yet",
      summary: lifecycleSummary[jobStatus] ?? lifecycleSummary.not_analyzed,
      primaryDriver: null,
      evidence: [],
      riskFactors: [],
      mitigatingFactors: [],
      uncertainty: jobStatus === "stale" ? ["This result no longer matches the current PR head and should be treated as historical until reanalyzed."] : jobStatus === "failed" ? ["The analysis attempt did not finish successfully, so this signal is not current."] : [],
      validationState: jobStatus === "failed" ? "failed" : jobStatus === "running" ? "pending" : jobStatus === "queued" ? "pending" : "not_available",
      compressedSurface: { mustReview: 0, review: 0, skim: 0, ignore: 0 },
      promotedFiles: [],
    };
  }

  const evidence = analysis.findings.map(summarizeFinding);
  const priority = analysis.findings.some((finding) => finding.severity === "critical" || finding.severity === "high")
    ? "must_review"
    : analysis.findings.some((finding) => finding.severity === "medium")
      ? "review"
      : analysis.findings.some((finding) => finding.severity === "low")
        ? "skim"
        : "ignore";

  const firstFinding = analysis.findings[0];
  const primaryDriver = firstFinding ? firstFinding.filePath || firstFinding.title : null;
  const confidence = analysis.findings.length > 0
    ? Number((analysis.findings.reduce((sum, item) => sum + Number(item.confidence ?? 0), 0) / analysis.findings.length).toFixed(2))
    : 0;
  const overallScore = analysis.findings.length > 0
    ? Math.min(100, Math.round(analysis.findings.reduce((sum, item) => sum + severityWeight(item.severity), 0) / analysis.findings.length))
    : 0;
  const riskFactors = Array.from(
    new Set(analysis.findings.flatMap((finding) => [finding.category, finding.title]))
  ).slice(0, 8);
  const mitigatingFactors = analysis.findings
    .filter((finding) => finding.severity === "low")
    .map((finding) => finding.title)
    .slice(0, 8);
  const uncertainty = analysis.findings.some((finding) => finding.confidence < 0.5)
    ? ["Some findings have lower confidence and may need additional context before a final judgment."]
    : [];

  return {
    status: job.status ?? "completed",
    analyzedAt: analysis.analyzedAt ?? job.analyzedAt ?? null,
    analysisVersion: analysis.model ? "v1" : null,
    runId: job.id ?? null,
    headSha: job.headSha ?? null,
    current: job.current ?? true,
    stale: Boolean(job.stale),
    overallScore,
    priority,
    reviewDecision: priority,
    confidence,
    confidenceLabel: buildConfidenceLabel(confidence),
    summary: analysis.summary || "Surface completed the deterministic attention assessment.",
    primaryDriver,
    evidence,
    riskFactors,
    mitigatingFactors,
    uncertainty,
    validationState: "unknown",
    compressedSurface: {
      mustReview: analysis.findings.filter((finding) => finding.severity === "critical" || finding.severity === "high").length,
      review: analysis.findings.filter((finding) => finding.severity === "medium").length,
      skim: analysis.findings.filter((finding) => finding.severity === "low").length,
      ignore: 0,
    },
    promotedFiles: analysis.findings.map((finding) => ({
      filePath: finding.filePath,
      decision: toPriority(finding.severity),
      severity: finding.severity,
      explanation: finding.explanation,
    })),
  };
}
