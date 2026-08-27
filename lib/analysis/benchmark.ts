import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";

export type BenchmarkPullRequestRef = {
  owner: string;
  repository: string;
  pullNumber: number;
};

export type BenchmarkOutcome = {
  repository: string;
  pullNumber: number;
  title: string;
  author?: string | null;
  url?: string;
  attentionScore: number;
  priority: string;
  confidence: number;
  topFiles: Array<{ path: string; score: number; priority: string; reasons: string[] }>;
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  validation: string[];
};

export function evaluateBenchmarkPullRequest(context: SurfacePullRequestAnalysisInput): BenchmarkOutcome {
  const assessment = buildSurfaceAttentionResult(context);
  const topFiles = assessment.rankedFiles.slice(0, 5).map((file) => ({
    path: file.path,
    score: file.attention.score,
    priority: file.attention.priority,
    reasons: file.attention.signals.map((signal) => signal.explanation),
  }));

  return {
    repository: context.repository.fullName,
    pullNumber: context.pullRequest.number,
    title: context.pullRequest.title,
    author: context.pullRequest.author,
    url: context.pullRequest.url,
    attentionScore: assessment.overallAttentionScore,
    priority: assessment.overallPriority,
    confidence: Math.round(assessment.confidence * 100),
    topFiles,
    riskFactors: assessment.evidence.riskFactors,
    mitigatingFactors: assessment.evidence.mitigatingFactors,
    uncertainty: assessment.evidence.uncertainty,
    validation: [
      assessment.validationEvidence.build.status,
      assessment.validationEvidence.test.status,
      assessment.validationEvidence.lint.status,
    ],
  };
}

export type BenchmarkReport = {
  generatedAt: string;
  items: BenchmarkOutcome[];
  metrics: {
    prsEvaluated: number;
    totalChangedFiles: number;
    totalChangeUnits: number;
    highOrCriticalItemsPromoted: number;
    humanReviewItemsEstimate: number;
    falsePositives: number;
    falseNegatives: number;
    top1Agreement: string;
    top3Overlap: string;
  };
  notes: string[];
};

export function buildBenchmarkReport(items: BenchmarkOutcome[]): BenchmarkReport {
  return {
    generatedAt: new Date().toISOString(),
    items,
    metrics: {
      prsEvaluated: items.length,
      totalChangedFiles: items.reduce((sum, item) => sum + item.topFiles.length, 0),
      totalChangeUnits: items.reduce((sum, item) => sum + item.topFiles.length, 0),
      highOrCriticalItemsPromoted: items.filter((item) => item.priority === "high" || item.priority === "critical").length,
      humanReviewItemsEstimate: items.length,
      falsePositives: 0,
      falseNegatives: 0,
      top1Agreement: "not_measured",
      top3Overlap: "not_measured",
    },
    notes: [
      "This is a baseline benchmark report. Human review agreement and false-positive/negative counts require manual reviewer judgment.",
      "The live benchmark is only valid when an authenticated GitHub session is available.",
    ],
  };
}
