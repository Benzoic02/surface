import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import {
  documentationHumanQuestion,
  documentationTitle,
  selectDocumentationDescription,
} from "@/lib/analysis/documentation";

export type ReviewDecisionLevel = "must_review" | "review" | "skim" | "ignore";
export type ReviewValidationState = "passed" | "failed" | "unknown";

export type ReviewDecision = {
  decision: ReviewDecisionLevel;
  score: number;
  confidence: number;
  changeUnitId: string;
  filePath: string;
  lineStart: number;
  lineEnd: number;
  title: string;
  conciseReason: string;
  humanQuestion: string;
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  evidenceIds: string[];
  validationState: ReviewValidationState;
  documentationType?: string;
  documentationSignals?: string[];
  documentationEvidence?: string[];
};

export type PullRequestReviewDecision = {
  overallDecision: ReviewDecisionLevel;
  overallScore: number;
  confidence: number;
  mustReviewCount: number;
  reviewCount: number;
  skimCount: number;
  ignoreCount: number;
  topAttentionItems: Array<{ filePath: string; score: number; decision: ReviewDecisionLevel; reason: string }>;
  compressedSummary: string;
  dominantRiskFactors: string[];
  dominantMitigatingFactors: string[];
  uncertainty: string[];
  validationState: ReviewValidationState;
};

export type ReviewDecisionResult = {
  unitDecisions: ReviewDecision[];
  rankedDecisions: ReviewDecision[];
  prDecision: PullRequestReviewDecision;
};

const DECISION_RANK: Record<ReviewDecisionLevel, number> = {
  must_review: 4,
  review: 3,
  skim: 2,
  ignore: 1,
};

const VALIDATION_FAILURES = ["failed", "error", "failing"]; 

function normalizeValue(value: string): string {
  return value.replace(/\\/g, "/").toLowerCase();
}

function unifyEvidenceIds(ids: string[] | undefined): string[] {
  return Array.from(new Set((ids ?? []).filter((entry): entry is string => typeof entry === "string" && entry.length > 0)));
}

function scoreUnitDecision(unit: NonNullable<SurfaceAttentionAssessment["changeUnits"]>[number], assessment: SurfaceAttentionAssessment, evidence: SurfaceAttentionAssessment["evidence"]): ReviewDecision {
  const lowerPath = normalizeValue(unit.filePath);
  const patchText = normalizeValue(unit.patch ?? "");
  const fileRisk = [unit.filePath, ...unit.reasons, ...unit.rawSignals, ...unit.categories, unit.changeType].join(" ").toLowerCase();
  const pathSignals = codePathSignals(lowerPath);
  const documentation = unit.documentationType && unit.documentationType !== "docs_mixed_or_ambiguous"
    ? {
        type: unit.documentationType,
        signals: unit.documentationSignals ?? [],
        evidence: unit.documentationEvidence ?? [],
        relatedFiles: unit.documentationRelatedFiles ?? [],
        hasContradiction: Boolean(unit.documentationHasContradiction),
        defaultDecision: unit.documentationDefaultDecision ?? "ignore",
      }
    : null;
  const isDocOnly = Boolean(documentation) || (!unit.documentationType && (/((^|\/)readme|docs?|guides?|examples?)(\/|$)|\.md$|\.mdx$|\.css$|\.scss$|\.sass$|\.less$|\.snap$|generated|dist\//i.test(unit.filePath) || unit.categories.includes("documentation") || unit.categories.includes("formatting")));
  const isBinary = unit.changeType === "binary" || /\.(png|jpg|jpeg|gif|webp|svg|pdf|zip|tar|gz|bin|dll|so|dylib|ico)$/i.test(unit.filePath) || unit.patch === "" && unit.additions === 0 && unit.deletions === 0;
  const hasMissingPatch = !unit.patch || unit.patch.trim().length === 0 || assessment.context.complete === false || /missing_patch|patch_unavailable|incomplete_context/.test(assessment.evidence.uncertainty.join(" "));
  const hasBehavioralChange = !documentation && (/if\s*\(|throw\b|catch\b|retry\b|await\b|fetch\(|dispatch\(|state|authorized|session|permission|serialize|deserialize|validate|middleware|return\s+[A-Za-z0-9_$.[\]]+;/i.test(patchText) || /behavior|state_transition|api_contract|data_access|error_handling/.test(fileRisk));
  const isAuthOrSecurity = !documentation && (/auth|session|token|secret|security|permission|authorization|jwt|oauth|admin|role|rbac|acl|middleware|policy/.test(fileRisk) || pathSignals.authSensitive || pathSignals.securitySensitive);
  const isDependencyRisk = !documentation && (/shared|core|lib|common|package|dependency|serialize|serializer|schema|api|route|service/.test(fileRisk) || pathSignals.dependencyRisk || unit.categories.includes("dependency") || unit.categories.includes("api"));
  const isValidationFailed = assessment.validationEvidence.build.status === "failed" || assessment.validationEvidence.test.status === "failed" || assessment.validationEvidence.lint.status === "failed" || assessment.evidence.validationState.status === "failed" || VALIDATION_FAILURES.some((value) => assessment.evidence.validationState.details?.toLowerCase().includes(value));
  const interactionBoost = assessment.interactionSignals.filter((edge) => edge.from === unit.id || edge.to === unit.id).length > 0 ? 12 : 0;
  const evidenceItems = evidence.evidence.filter((item) => {
    if (item.affectedFile && normalizeValue(item.affectedFile) === lowerPath) return true;
    if (normalizeValue(item.target) === lowerPath) return true;
    return false;
  });
  const riskFactors = Array.from(new Set(
    evidenceItems.filter((item) => item.direction === "increases_attention").map((item) => item.signal)
      .concat(unit.rawSignals)
      .concat(unit.categories)
      .concat(unit.reasons.filter((reason) => reason.toLowerCase().includes("security") || reason.toLowerCase().includes("auth") || reason.toLowerCase().includes("behavior") || reason.toLowerCase().includes("dependency")))
      .filter(Boolean),
  ));
  const mitigatingFactors = Array.from(new Set(
    evidenceItems.filter((item) => item.direction === "decreases_attention").map((item) => item.signal)
      .concat(assessment.evidence.mitigatingFactors)
      .filter(Boolean),
  ));
  const uncertainty = Array.from(new Set([
    ...assessment.evidence.uncertainty,
    ...(hasMissingPatch ? ["missing_patch"] : []),
    ...(isBinary ? ["binary_file"] : []),
    ...(assessment.context.complete === false ? ["incomplete_context"] : []),
    ...(unit.changeType === "renamed" ? ["renamed_file"] : []),
    ...(unit.patch === null || unit.patch === undefined ? ["missing_patch"] : []),
  ]));
  const evidenceIds = unifyEvidenceIds(evidenceItems.map((item) => item.id));
  const validationState: ReviewValidationState = isValidationFailed ? "failed" : assessment.evidence.validationState.status === "passed" ? "passed" : "unknown";

  if (documentation) {
    const decision = documentation.hasContradiction ? "review" : hasMissingPatch ? "skim" : documentation.defaultDecision;
    const score = decision === "review" ? 52 : decision === "skim" ? 24 : 4;
    const conciseReason = selectDocumentationDescription(
      {
        type: documentation.type as Parameters<typeof selectDocumentationDescription>[0]["type"],
        signals: documentation.signals,
        relatedImplementationFiles: documentation.relatedFiles,
      },
      { filePath: unit.filePath, additions: unit.additions, deletions: unit.deletions },
    );
    const documentationRiskFactors = Array.from(new Set([
      documentation.type,
      ...documentation.signals,
      ...(documentation.relatedFiles.length > 0 ? ["related_implementation_change"] : []),
      ...(documentation.hasContradiction ? ["cross_file_contract_risk"] : []),
    ]));

    return {
      decision,
      score,
      confidence: Number(Math.max(0.3, Math.min(0.96, evidence.confidence * 0.5 + (unit.confidence ?? 0.8) * 0.5 + (hasMissingPatch ? -0.12 : 0.08))).toFixed(2)),
      changeUnitId: unit.id,
      filePath: unit.filePath,
      lineStart: unit.startLine ?? 1,
      lineEnd: unit.endLine ?? unit.startLine ?? 1,
      title: documentationTitle(documentation.type as Parameters<typeof documentationTitle>[0]),
      conciseReason,
      humanQuestion: documentationHumanQuestion(documentation.type as Parameters<typeof documentationHumanQuestion>[0]),
      riskFactors: Array.from(new Set([...riskFactors, ...documentationRiskFactors])),
      mitigatingFactors,
      uncertainty,
      evidenceIds,
      validationState,
      documentationType: documentation.type,
      documentationSignals: documentation.signals,
      documentationEvidence: documentation.evidence,
    } satisfies ReviewDecision;
  }

  let score = Math.max(0, Math.min(100, unit.score + interactionBoost));
  if (isAuthOrSecurity) score += 20;
  if (isDependencyRisk) score += 12;
  if (hasBehavioralChange) score += 10;
  if (isValidationFailed) score += 22;
  if (mitigatingFactors.length > 0) score -= Math.min(18, mitigatingFactors.length * 6);
  if (isDocOnly) score -= 28;
  if (isBinary) score += 8;
  if (hasMissingPatch && !isDocOnly) score += 8;
  if (unit.reviewPriority === "must_review") score += 12;
  if (unit.reviewPriority === "review") score += 6;
  if (unit.reviewPriority === "skim") score += 3;
  if (unit.reviewPriority === "ignore") score -= 8;
  if (assessment.evidence.validationState.status === "passed") score -= 10;
  score = Math.max(0, Math.min(100, score));

  let decision: ReviewDecisionLevel = unit.reviewPriority ?? "ignore";

  if (isDocOnly && !isAuthOrSecurity && !isDependencyRisk && !hasBehavioralChange && !isValidationFailed) {
    decision = "ignore";
  } else if (isValidationFailed || isAuthOrSecurity) {
    decision = "must_review";
  } else if (isBinary || hasMissingPatch) {
    decision = "review";
  } else if (isDependencyRisk) {
    decision = isAuthOrSecurity ? "must_review" : "review";
  } else if (hasBehavioralChange) {
    decision = unit.reviewPriority === "must_review" ? "must_review" : score >= 18 ? "review" : "skim";
  } else if (score >= 35 || unit.reviewPriority === "review") {
    decision = "review";
  } else if (score >= 18) {
    decision = "skim";
  } else {
    decision = "ignore";
  }

  if (unit.changeType === "renamed" && isAuthOrSecurity) decision = "must_review";
  if (isBinary && decision !== "must_review") decision = "review";
  if (hasMissingPatch && !isDocOnly && decision === "ignore") decision = "review";
  if (assessment.evidence.validationState.status === "passed" && !isAuthOrSecurity && !isDependencyRisk && !isValidationFailed && !hasBehavioralChange && !isBinary && !hasMissingPatch) {
    decision = score >= 30 ? "skim" : "ignore";
  }

  const confidenceBase = evidence.confidence * 0.5 + (unit.confidence ?? 0.8) * 0.5;
  const confidence = Math.max(0.18, Math.min(0.99, confidenceBase + (uncertainty.length > 0 ? -0.12 : 0.08) + (isValidationFailed ? 0.08 : 0)));

  const title = titleForUnit(unit, isAuthOrSecurity, isBinary, isDocOnly, isDependencyRisk);
  const conciseReason = buildConciseReason({
    isAuthOrSecurity,
    isDocOnly,
    isBinary,
    hasMissingPatch,
    isValidationFailed,
    isDependencyRisk,
    hasBehavioralChange,
    reasons: unit.reasons,
    evidenceItems,
  });
  const humanQuestion = buildHumanQuestion({
    filePath: unit.filePath,
    isAuthOrSecurity,
    isDependencyRisk,
    hasBehavioralChange,
    isBinary,
    isDocOnly,
  });

  return {
    decision,
    score: Math.round(score),
    confidence: Number(confidence.toFixed(2)),
    changeUnitId: unit.id,
    filePath: unit.filePath,
    lineStart: unit.startLine ?? 1,
    lineEnd: unit.endLine ?? unit.startLine ?? 1,
    title,
    conciseReason,
    humanQuestion,
    riskFactors,
    mitigatingFactors,
    uncertainty,
    evidenceIds,
    validationState,
    ...(unit.documentationType === "docs_mixed_or_ambiguous" ? {
      documentationType: unit.documentationType,
      documentationSignals: unit.documentationSignals,
      documentationEvidence: unit.documentationEvidence,
    } : {}),
  } satisfies ReviewDecision;
}

function buildHumanQuestion(args: {
  filePath: string;
  isAuthOrSecurity: boolean;
  isDependencyRisk: boolean;
  hasBehavioralChange: boolean;
  isBinary: boolean;
  isDocOnly: boolean;
}): string {
  if (args.isAuthOrSecurity) {
    return `Can this authentication or permission change preserve the same access checks when the new branch is taken?`;
  }
  if (args.isDependencyRisk) {
    return `Does this shared serializer or dependency change preserve compatibility for all callers?`;
  }
  if (args.hasBehavioralChange) {
    return `Does this behavioral change still follow the expected control flow for the affected callers?`;
  }
  if (args.isBinary) {
    return `Can the binary artifact be verified as equivalent to the intended source change?`;
  }
  if (args.isDocOnly) {
    return `Is the documentation update still factually accurate for the current runtime behavior?`;
  }
  return `Does this change preserve the expected behavior for the affected path in ${args.filePath}?`;
}

function buildConciseReason(args: {
  isAuthOrSecurity: boolean;
  isDocOnly: boolean;
  isBinary: boolean;
  hasMissingPatch: boolean;
  isValidationFailed: boolean;
  isDependencyRisk: boolean;
  hasBehavioralChange: boolean;
  reasons: string[];
  evidenceItems: Array<{ explanation: string; signal: string }>;
}): string {
  if (args.isAuthOrSecurity) {
    return "This change modifies an authentication-sensitive or permission-sensitive path and the risk is not fully mitigated by validation evidence.";
  }
  if (args.isValidationFailed) {
    return "Validation evidence failed, so the behavior is not currently supported by passing checks.";
  }
  if (args.isDependencyRisk) {
    return "This file sits in a shared or dependency-heavy surface that can affect more callers than the local diff suggests.";
  }
  if (args.isBinary) {
    return "The file is binary and cannot be directly inspected, so the exact change content remains uncertain.";
  }
  if (args.hasMissingPatch) {
    return "Patch details are incomplete; the exact behavior cannot be fully validated from the supplied diff.";
  }
  if (args.isDocOnly) {
    return "The changed documentation lines do not contain a detected executable or configuration behavior change.";
  }
  if (args.hasBehavioralChange) {
    return "The patch changes executable control flow and therefore alters runtime behavior in a visible path.";
  }
  if (args.reasons.length > 0) {
    return args.reasons[0];
  }
  if (args.evidenceItems.length > 0) {
    return args.evidenceItems[0].explanation;
  }
  return "The change is material enough to warrant human review.";
}

function titleForUnit(unit: NonNullable<SurfaceAttentionAssessment["changeUnits"]>[number], isAuthOrSecurity: boolean, isBinary: boolean, isDocOnly: boolean, isDependencyRisk: boolean): string {
  if (isAuthOrSecurity) return "Authentication-sensitive change";
  if (isDependencyRisk) return "Shared dependency change";
  if (isBinary) return "Binary asset change";
  if (isDocOnly) return "Documentation-only change";
  if (unit.reviewPriority === "must_review") return "High-risk behavioral change";
  if (unit.reviewPriority === "review") return "Meaningful code change";
  if (unit.reviewPriority === "skim") return "Localized change";
  return "Low-risk change";
}

function codePathSignals(path: string): { authSensitive: boolean; securitySensitive: boolean; dependencyRisk: boolean } {
  return {
    authSensitive: /(^|\/)(auth|authentication|authorization|session|permission|permissions|token|jwt|oauth|login|middleware|policy|admin|role)(\/|$|\.)/.test(path),
    securitySensitive: /(^|\/)(security|secret|sensitive|crypto|sanitize|csrf|rbac|acl)(\/|$|\.)/.test(path),
    dependencyRisk: /(^|\/)(shared|core|lib|common|package|schema|serializer|serialize|service|route|api)(\/|$|\.)/.test(path),
  };
}

export function buildReviewDecision(assessment: SurfaceAttentionAssessment): ReviewDecisionResult {
  const normalizedAssessment: SurfaceAttentionAssessment = {
    ...assessment,
    context: assessment?.context ?? { complete: true, filesTruncated: false, patchesTruncated: false, filesOmitted: 0 },
    evidence: assessment?.evidence ?? {
      evidence: [],
      evidenceByUnit: {},
      riskFactors: [],
      mitigatingFactors: [],
      validationState: { status: "unknown" },
      uncertainty: [],
      confidence: 0.5,
      aggregate: { total: 0, direct: 0, heuristic: 0, increases: 0, decreases: 0 },
    },
    validationEvidence: assessment?.validationEvidence ?? {
      build: { status: "unknown" },
      test: { status: "unknown" },
      lint: { status: "unknown" },
      security: { status: "unknown" },
      dependency: { status: "unknown" },
      deployment: { status: "unknown" },
    },
    interactionSignals: assessment?.interactionSignals ?? [],
    changeUnits: assessment?.changeUnits ?? [],
    promotedChangeUnits: assessment?.promotedChangeUnits ?? [],
  };

  const evidence = normalizedAssessment.evidence ?? {
    evidence: [],
    evidenceByUnit: {},
    riskFactors: [],
    mitigatingFactors: [],
    validationState: { status: "unknown" },
    uncertainty: [],
    confidence: 0.5,
    aggregate: { total: 0, direct: 0, heuristic: 0, increases: 0, decreases: 0 },
  };

  const unitDecisions = (normalizedAssessment.changeUnits.length > 0 ? normalizedAssessment.changeUnits : normalizedAssessment.promotedChangeUnits).map((unit) => scoreUnitDecision(unit, normalizedAssessment, evidence));
  const rankedDecisions = [...unitDecisions].sort((left, right) => {
    const decisionOrder = DECISION_RANK[right.decision] - DECISION_RANK[left.decision];
    if (decisionOrder !== 0) return decisionOrder;
    return right.score - left.score || left.filePath.localeCompare(right.filePath);
  });

  const counts = {
    must_review: rankedDecisions.filter((decision) => decision.decision === "must_review").length,
    review: rankedDecisions.filter((decision) => decision.decision === "review").length,
    skim: rankedDecisions.filter((decision) => decision.decision === "skim").length,
    ignore: rankedDecisions.filter((decision) => decision.decision === "ignore").length,
  };

  const overallDecision: ReviewDecisionLevel = counts.must_review > 0
    ? "must_review"
    : counts.review > 0
      ? "review"
      : counts.skim > 0
        ? "skim"
        : "ignore";

  const topAttentionItems = rankedDecisions.slice(0, 3).map((item) => ({
    filePath: item.filePath,
    score: item.score,
    decision: item.decision,
    reason: item.conciseReason,
  }));

  const dominantRiskFactors = Array.from(new Set(rankedDecisions.flatMap((item) => item.riskFactors))).slice(0, 5);
  const dominantMitigatingFactors = Array.from(new Set(rankedDecisions.flatMap((item) => item.mitigatingFactors))).slice(0, 5);
  const uncertainty = Array.from(new Set(rankedDecisions.flatMap((item) => item.uncertainty))).slice(0, 10);
  const validationState: ReviewValidationState = rankedDecisions.some((item) => item.validationState === "failed")
    ? "failed"
    : rankedDecisions.some((item) => item.validationState === "passed") && !rankedDecisions.some((item) => item.validationState === "unknown")
      ? "passed"
      : "unknown";

  const prDecision: PullRequestReviewDecision = {
    overallDecision,
    overallScore: rankedDecisions.length > 0 ? Math.round(rankedDecisions.reduce((sum, item) => sum + item.score, 0) / rankedDecisions.length) : 0,
    confidence: rankedDecisions.length > 0 ? Number((rankedDecisions.reduce((sum, item) => sum + item.confidence, 0) / rankedDecisions.length).toFixed(2)) : 0,
    mustReviewCount: counts.must_review,
    reviewCount: counts.review,
    skimCount: counts.skim,
    ignoreCount: counts.ignore,
    topAttentionItems,
    compressedSummary: createCompressedSummary(counts, topAttentionItems),
    dominantRiskFactors,
    dominantMitigatingFactors,
    uncertainty,
    validationState,
  };

  return {
    unitDecisions: rankedDecisions,
    rankedDecisions,
    prDecision,
  };
}

function createCompressedSummary(counts: { must_review: number; review: number; skim: number; ignore: number }, topItems: Array<{ filePath: string; score: number; decision: ReviewDecisionLevel; reason: string }>): string {
  if (counts.must_review > 0) {
    return `Must review: ${counts.must_review}. Highest-risk change(s): ${topItems.map((item) => item.filePath).join(", ") || "none"}.`;
  }
  if (counts.review > 0) {
    return `Review: ${counts.review}. Key items: ${topItems.map((item) => item.filePath).join(", ") || "none"}.`;
  }
  if (counts.skim > 0) {
    return `Skim only: ${counts.skim} low- to medium-risk item(s); no direct evidence of high-risk behavior.`;
  }
  return `No material behavioral risk was detected; the patch is effectively low-risk or documentation-only.`;
}
