import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import type { DocumentationDiffType } from "@/lib/analysis/documentation";

export type SurfaceAnalysisSeverity = "low" | "medium" | "high" | "critical";
export type SurfaceAnalysisCategory =
  | "security"
  | "correctness"
  | "regression"
  | "performance"
  | "data_integrity"
  | "compatibility"
  | "maintainability";

export type SurfaceAnalysisFinding = {
  severity: SurfaceAnalysisSeverity;
  category: SurfaceAnalysisCategory;
  title: string;
  explanation: string;
  filePath: string;
  startLine: number | null;
  endLine: number | null;
  evidence: string;
  suggestedFix: string | null;
  confidence: number;
  documentationType?: DocumentationDiffType;
  documentationSignals?: string[];
  documentationEvidence?: string[];
};

export type SurfaceAnalysisResult = {
  pullRequest: {
    id: string;
    number: number;
    repositoryFullName: string;
  };
  repository: {
    owner: string;
    name: string;
    fullName: string;
  };
  provider: string;
  model: string;
  analyzedAt: string;
  status: "completed";
  context: SurfacePullRequestAnalysisInput["completeness"];
  summary: string;
  findings: SurfaceAnalysisFinding[];
  metrics?: {
    totalChangedLines: number;
    linesToReview: number;
    estimatedReviewTimeSavedMinutes: number;
  };
  attention?: {
    counts: {
      mustReview: number;
      review: number;
      skim: number;
      ignore: number;
    };
    items: Array<{
      filePath: string;
      decision: "must_review" | "review" | "skim" | "ignore";
      title: string;
      explanation: string;
      startLine: number | null;
      endLine: number | null;
      additions: number;
      deletions: number;
    }>;
  };
};