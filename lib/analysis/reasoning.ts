import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import { createGeminiProvider } from "./providers/gemini";
import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";

export type ReasoningConfidence = "high_confidence" | "medium_confidence" | "low_confidence" | "insufficient_evidence";
export type ReasoningSeverity = "low" | "medium" | "high";

export type AttentionReasoningEvidence = {
  type: "deterministic_signal" | "validation_evidence" | "repository_evidence" | "interaction_evidence" | "patch_snippet";
  filePath?: string;
  startLine?: number;
  endLine?: number;
  summary: string;
};

export type AttentionFinding = {
  title: string;
  severity: ReasoningSeverity;
  explanation: string;
  filePath: string;
  startLine: number;
  endLine: number;
  evidence: AttentionReasoningEvidence[];
  recommendation: string;
  confidence: ReasoningConfidence;
};

export type AttentionReasoning = {
  executiveSummary: string;
  attentionNarrative: string;
  keyRisks: string[];
  importantRelationships: string[];
  recommendedReviewOrder: Array<{ order: number; filePath: string; reason: string }>;
  confidence: ReasoningConfidence;
  uncertainty: string[];
  findings: AttentionFinding[];
};

export type SurfaceAttentionContext = {
  pullRequest: { id: string; number: number; repositoryFullName: string; title?: string };
  repository: { owner: string; name: string; fullName: string };
  promotedUnits: Array<{
    id: string;
    filePath: string;
    startLine?: number;
    endLine?: number;
    score: number;
    reviewPriority: string;
    reasons: string[];
    categories: string[];
    rawSignals: string[];
  }>;
  omittedFiles: string[];
  attentionEvidence: {
    overallScore: number;
    overallPriority: string;
    confidence: number;
    changeUnits: Array<{
      id: string;
      filePath: string;
      startLine?: number;
      endLine?: number;
      score: number;
      reviewPriority: string;
      reasons: string[];
      categories: string[];
      rawSignals: string[];
    }>;
  };
  codeEvidence: Array<{
    filePath: string;
    startLine?: number;
    endLine?: number;
    patch: string;
    changeType: string;
  }>;
  validationEvidence: {
    build: { status: string; details?: string };
    test: { status: string; details?: string };
    lint: { status: string; details?: string };
    security: { status: string; details?: string };
    dependency: { status: string; details?: string };
    deployment: { status: string; details?: string };
  };
  repositoryEvidence: Array<{ filePath: string; signal: string; explanation: string }>;
  interactionEvidence: Array<{ from: string; to: string; reason: string; strength: number }>;
  uncertainty: string[];
  tokenEstimate: number;
};

export type SurfaceReasoningProvider = {
  name: string;
  reason(context: SurfaceAttentionContext): Promise<AttentionReasoning>;
};

export function buildAttentionReasoningContext(assessment: SurfaceAttentionAssessment): SurfaceAttentionContext {
  const promotedUnits = assessment.changeUnits.filter((unit) => unit.reviewPriority === "must_review" || unit.reviewPriority === "review");
  const ignored = assessment.rankedFiles
    .map((file) => file.path)
    .filter((filePath) => !promotedUnits.some((unit) => unit.filePath === filePath));

  const codeEvidence = assessment.changeUnits
    .filter((unit) => promotedUnits.some((promoted) => promoted.id === unit.id))
    .map((unit) => ({
      filePath: unit.filePath,
      startLine: unit.startLine,
      endLine: unit.endLine,
      patch: unit.patch,
      changeType: unit.changeType,
    }));

  const repositoryEvidence = assessment.repositoryAware?.blastRadius
    ? Object.entries(assessment.repositoryAware.blastRadius).flatMap(([filePath, radius]) =>
        radius.signals.map((signal) => ({ filePath, signal: signal.signal, explanation: signal.explanation })))
    : [];

  const promotedChangeUnits = promotedUnits.map((unit) => ({
    id: unit.id,
    filePath: unit.filePath,
    startLine: unit.startLine,
    endLine: unit.endLine,
    score: unit.score,
    reviewPriority: unit.reviewPriority,
    reasons: unit.reasons,
    categories: unit.categories,
    rawSignals: unit.rawSignals,
  }));

  return {
    pullRequest: {
      id: assessment.pullRequest.id,
      number: assessment.pullRequest.number,
      repositoryFullName: assessment.pullRequest.repositoryFullName,
      title: assessment.pullRequest.repositoryFullName,
    },
    repository: assessment.repository,
    promotedUnits: promotedChangeUnits,
    omittedFiles: ignored,
    attentionEvidence: {
      overallScore: assessment.overallAttentionScore,
      overallPriority: assessment.overallPriority,
      confidence: assessment.confidence,
      changeUnits: promotedChangeUnits,
    },
    codeEvidence,
    validationEvidence: assessment.validationEvidence,
    repositoryEvidence,
    interactionEvidence: assessment.interactionSignals,
    uncertainty: assessment.explanations.length > 0 ? ["Reasoning is limited to the supplied attention surface and may miss uncaptured repository behavior."] : ["No explicit reasoning evidence was available."],
    tokenEstimate: Math.max(256, codeEvidence.length * 180 + repositoryEvidence.length * 40),
  };
}

const DEFAULT_REASONING_RESULT: AttentionReasoning = {
  executiveSummary: "No promoted changes required reasoning beyond the deterministic attention surface.",
  attentionNarrative: "The deterministic engine selected no high-priority units for AI interpretation.",
  keyRisks: [],
  importantRelationships: [],
  recommendedReviewOrder: [],
  confidence: "insufficient_evidence",
  uncertainty: ["No promoted changes were available for AI reasoning."],
  findings: [],
};

export function sanitizeReasoningOutput(raw: Partial<AttentionReasoning>, validFiles: Set<string>): AttentionReasoning {
  const findings = Array.isArray(raw.findings) ? raw.findings.filter((finding) => {
    if (!finding || !finding.filePath || !validFiles.has(finding.filePath)) return false;
    if (!finding.title || !finding.explanation || !finding.recommendation) return false;
    if (!finding.severity || !["low", "medium", "high"].includes(finding.severity)) return false;
    if (typeof finding.startLine !== "number" || typeof finding.endLine !== "number") return false;
    if (finding.startLine < 1 || finding.endLine < 1 || finding.startLine > finding.endLine) return false;
    if (!Array.isArray(finding.evidence) || finding.evidence.length === 0) return false;
    return true;
  }) : [];

  return {
    executiveSummary: typeof raw.executiveSummary === "string" ? raw.executiveSummary : DEFAULT_REASONING_RESULT.executiveSummary,
    attentionNarrative: typeof raw.attentionNarrative === "string" ? raw.attentionNarrative : DEFAULT_REASONING_RESULT.attentionNarrative,
    keyRisks: Array.isArray(raw.keyRisks) ? raw.keyRisks.filter((risk): risk is string => typeof risk === "string") : [],
    importantRelationships: Array.isArray(raw.importantRelationships) ? raw.importantRelationships.filter((relationship): relationship is string => typeof relationship === "string") : [],
    recommendedReviewOrder: Array.isArray(raw.recommendedReviewOrder)
      ? raw.recommendedReviewOrder.filter((item) => item && typeof item.filePath === "string" && validFiles.has(item.filePath)).map((item, index) => ({
          order: typeof item.order === "number" ? item.order : index + 1,
          filePath: item.filePath,
          reason: typeof item.reason === "string" ? item.reason : "Evidence-based review guidance.",
        }))
      : [],
    confidence: (raw.confidence as ReasoningConfidence) ?? "insufficient_evidence",
    uncertainty: Array.isArray(raw.uncertainty) ? raw.uncertainty.filter((item): item is string => typeof item === "string") : [],
    findings,
  };
}

export class GeminiReasoningProvider implements SurfaceReasoningProvider {
  name = "gemini";
  constructor(private readonly sourceContext?: SurfacePullRequestAnalysisInput) {}

  async reason(context: SurfaceAttentionContext): Promise<AttentionReasoning> {
    const validFiles = new Set(context.codeEvidence.map((unit) => unit.filePath));

    if (context.codeEvidence.length === 0) {
      return DEFAULT_REASONING_RESULT;
    }

    if (!this.sourceContext || !process.env.GEMINI_API_KEY) return DEFAULT_REASONING_RESULT;

    const result = await createGeminiProvider().analyze(this.sourceContext);
    const response: Partial<AttentionReasoning> = {
      executiveSummary: result.summary,
      attentionNarrative: "Gemini reasoning was constrained to the deterministic attention surface and the validated pull request context.",
      keyRisks: result.findings.map((finding) => finding.title).slice(0, 10),
      importantRelationships: [],
      recommendedReviewOrder: result.findings
        .filter((finding) => validFiles.has(finding.filePath))
        .map((finding, index) => ({ order: index + 1, filePath: finding.filePath, reason: finding.explanation })),
      confidence: result.findings.length > 0 && result.findings.every((finding) => finding.confidence >= 0.8) ? "high_confidence" : "medium_confidence",
      uncertainty: [],
      findings: result.findings
        .filter((finding) => validFiles.has(finding.filePath))
        .map((finding) => ({
          title: finding.title,
          severity: finding.severity === "critical" ? "high" : finding.severity,
          explanation: finding.explanation,
          filePath: finding.filePath,
          startLine: finding.startLine ?? 1,
          endLine: finding.endLine ?? finding.startLine ?? 1,
          evidence: [{ type: "patch_snippet", filePath: finding.filePath, startLine: finding.startLine ?? 1, endLine: finding.endLine ?? finding.startLine ?? 1, summary: finding.evidence }],
          recommendation: finding.suggestedFix ?? "Review the validated finding against the surrounding change.",
          confidence: finding.confidence >= 0.8 ? "high_confidence" : finding.confidence >= 0.5 ? "medium_confidence" : "low_confidence",
        })),
    };

    return sanitizeReasoningOutput(response, validFiles);
  }
}

export async function reasonAboutAttention(
  attentionResult: SurfaceAttentionAssessment,
  provider: SurfaceReasoningProvider,
): Promise<AttentionReasoning> {
  const context = buildAttentionReasoningContext(attentionResult);
  const validFiles = new Set(context.codeEvidence.map((unit) => unit.filePath));

  if (validFiles.size === 0) {
    return DEFAULT_REASONING_RESULT;
  }

  try {
    const output = await provider.reason(context);
    return sanitizeReasoningOutput(output, validFiles);
  } catch {
    return {
      executiveSummary: "The reasoning provider failed, so only deterministic attention evidence is trusted.",
      attentionNarrative: "The engine selected a promoted change set, but the reasoning layer could not produce a grounded narrative.",
      keyRisks: [],
      importantRelationships: [],
      recommendedReviewOrder: [],
      confidence: "insufficient_evidence",
      uncertainty: ["The reasoning provider was unavailable or timed out."],
      findings: [],
    };
  }
}
