import type { SurfaceAnalysisFile, SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { ATTENTION_TAXONOMY, AttentionCategory, AttentionPriority, PRIORITY_BASE_POINTS, PRIORITY_RANK } from "./attention-taxonomy";
import { buildChangeUnits, type ChangeUnit } from "./change-units";
import {
  assessBlastRadius,
  buildChangeInteractionGraph,
  buildRepositoryContext,
  buildValidationEvidence,
  extractRepositoryDependencyEdges,
  scorePathSensitivity,
  type ValidationEvidence,
} from "./repository-aware";
import { buildEvidenceModel, type EvidenceModel } from "./evidence";

export type AttentionSignal = { type: string; points: number; explanation: string };
export type FileClassification = { categories: AttentionCategory[]; baseRisk: AttentionPriority; confidence: number; signals: AttentionSignal[] };
export type FileAttentionScore = { score: number; priority: AttentionPriority; signals: AttentionSignal[] };
export type RankedAttentionFile = SurfaceAnalysisFile & { classification: FileClassification; attention: FileAttentionScore };

export type AttentionContextSignals = {
  hasTestChanges: boolean;
  contextComplete: boolean;
  filesTruncated: boolean;
  patchesTruncated: boolean;
};

export type RankedAttentionFiles = {
  files: RankedAttentionFile[];
  summary: { totalFiles: number; highAttentionFiles: number; mediumAttentionFiles: number; lowAttentionFiles: number };
};

export type AttentionSurface = {
  attentionFiles: RankedAttentionFile[];
  secondaryFiles: RankedAttentionFile[];
  lowRiskFiles: RankedAttentionFile[];
  compression: { totalFiles: number; attentionFiles: number; reductionPercent: number };
};

export type RankedChangeUnit = Omit<ChangeUnit, "signals"> & {
  attentionLevel: AttentionPriority;
  confidence: number;
  scoreSignals: AttentionSignal[];
  signals: AttentionSignal[];
  rawSignals: ChangeUnit["signals"];
  repositorySignals: AttentionSignal[];
};

export type AttentionReviewDecision = "must_review" | "review" | "skim" | "ignore";

export type SurfaceAttentionAssessment = {
  pullRequest: { id: string; number: number; repositoryFullName: string };
  repository: SurfacePullRequestAnalysisInput["repository"];
  totalFiles: number;
  totalAdditions: number;
  totalDeletions: number;
  overallAttentionScore: number;
  overallPriority: AttentionPriority;
  overallScore: number;
  priority: AttentionPriority;
  reviewDecision: AttentionReviewDecision;
  rankedFiles: RankedAttentionFile[];
  attentionFiles: RankedAttentionFile[];
  secondaryFiles: RankedAttentionFile[];
  lowRiskFiles: RankedAttentionFile[];
  scoreSignals: AttentionSignal[];
  compression: AttentionSurface["compression"];
  context: SurfacePullRequestAnalysisInput["completeness"];
  confidence: number;
  evidence: EvidenceModel;
  changeUnits: RankedChangeUnit[];
  promotedChangeUnits: RankedChangeUnit[];
  promotedChanges: RankedChangeUnit[];
  compressedSurface: {
    mustReview: RankedChangeUnit[];
    review: RankedChangeUnit[];
    skim: RankedChangeUnit[];
    ignore: RankedChangeUnit[];
    totalChangeUnits: number;
    attentionCoverage: number;
    compressionRatio: number;
  };
  repositoryAware: {
    context: ReturnType<typeof buildRepositoryContext>;
    blastRadius: Record<string, ReturnType<typeof assessBlastRadius>>;
    interactionGraph: ReturnType<typeof buildChangeInteractionGraph>;
    validationEvidence: ValidationEvidence;
    confidence: number;
  };
  repoAwareSignals: Array<{ filePath: string; signal: string; explanation: string }>;
  dependencySignals: Array<{ from: string; to: string; relationship: string; strength: number; explanation: string }>;
  interactionSignals: Array<{ from: string; to: string; reason: string; strength: number }>;
  validationEvidence: ValidationEvidence;
  validationState: "passed" | "failed" | "unknown";
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  reasoning: { summary: string; narrative: string } | null;
  analysisVersion: string;
  explanations: string[];
};

export type SurfaceAttentionResult = SurfaceAttentionAssessment;

const TEST_PATH = /(^|[/\\])(__tests__|tests?|spec)([/\\]|\.|$)|\.(test|spec)\./i;
const LOW_VALUE_PATH = /(^|[/\\])(readme|docs?|styles?|snapshots?|generated|dist|build)([/\\]|\.|$)|\.(css|scss|sass|less|snap)$/i;

function matchesRule(file: SurfaceAnalysisFile, rule: typeof ATTENTION_TAXONOMY[number]): boolean {
  const value = `${file.path} ${file.previousFilename ?? ""} ${file.patch ?? ""}`;
  return rule.patterns.some((pattern) => pattern.test(value));
}

export function classifyChangedFile(file: SurfaceAnalysisFile, context: SurfacePullRequestAnalysisInput): FileClassification {
  const matched = ATTENTION_TAXONOMY.filter((rule) => matchesRule(file, rule));
  const categories = matched.map((rule) => rule.category);
  const changedLines = (file.patch ?? "").split("\n").filter((line) => /^[+-](?![+-])/.test(line)).map((line) => line.slice(1));
  if (changedLines.length > 0 && changedLines.every((line) => /^\s*(\/\/|\/\*|\*|#|<!--|-->|$)/.test(line))) categories.push("comments");
  const removedLines = (file.patch ?? "").split("\n").filter((line) => line.startsWith("-") && !line.startsWith("---")).map((line) => line.slice(1));
  const addedLinesInPatch = (file.patch ?? "").split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++" )).map((line) => line.slice(1));
  if (removedLines.length > 0 && removedLines.length === addedLinesInPatch.length && removedLines.every((line, index) => line.trim() === addedLinesInPatch[index]?.trim())) categories.push("formatting");
  if (file.previousFilename && !categories.includes("rename") && file.additions === 0 && file.deletions === 0) categories.push("rename");
  const baseRisk = matched.reduce<AttentionPriority>((highest, rule) => PRIORITY_RANK[rule.priority] > PRIORITY_RANK[highest] ? rule.priority : highest, "low");
  const signals = matched.map((rule) => ({ type: "sensitive_path", points: PRIORITY_RANK[rule.priority] === 3 ? 25 : PRIORITY_RANK[rule.priority] === 2 ? 15 : 5, explanation: rule.explanation }));
  if (file.status === "removed") signals.push({ type: "deleted_file", points: 8, explanation: "A file was deleted and its callers may require review." });
  if (file.isBinary) signals.push({ type: "binary_file", points: 0, explanation: "Binary content cannot be inspected by the deterministic patch classifier." });
  if (file.patchOmitted || file.patch === null) signals.push({ type: "patch_unavailable", points: 0, explanation: "The patch is unavailable, so behavioral classification is incomplete." });
  const confidence = file.isBinary || file.patchOmitted || file.patch === null ? 0.55 : context.completeness.complete ? 0.95 : 0.8;
  return { categories, baseRisk, confidence, signals };
}

function countHunks(patch: string | null): number { return patch ? (patch.match(/^@@/gm) ?? []).length : 0; }
function addedLines(patch: string | null): string[] { return patch ? patch.split("\n").filter((line) => line.startsWith("+") && !line.startsWith("+++")) : []; }

export function calculateAttentionScore(fileRisk: FileClassification, contextSignals: AttentionContextSignals, file?: SurfaceAnalysisFile): FileAttentionScore {
  const signals: AttentionSignal[] = [...fileRisk.signals.filter((signal) => signal.points > 0)];
  const additions = Math.max(0, file?.additions ?? 0);
  const deletions = Math.max(0, file?.deletions ?? 0);
  const magnitude = Math.min(15, Math.ceil((additions + deletions) / 20) + Math.min(5, countHunks(file?.patch ?? null)));
  if (magnitude) signals.push({ type: "change_magnitude", points: magnitude, explanation: `${additions} additions, ${deletions} deletions, and ${countHunks(file?.patch ?? null)} changed hunks.` });
  const sensitive = fileRisk.baseRisk === "critical" ? 20 : fileRisk.baseRisk === "high" ? 15 : 0;
  if (sensitive) signals.push({ type: "sensitive_area", points: sensitive, explanation: `The file is classified as ${fileRisk.baseRisk}-risk based on its path and content signals.` });
  const lines = addedLines(file?.patch ?? null).join("\n");
  const behavioralMatches = [/[?] if\b|\bif\s*\(/i, /\b(for|while|switch)\s*[(]/i, /\b(try|catch|throw|retry)\b/i, /\b(async|await|Promise)\b/i, /\b(fetch|axios|http)\b/i, /\b(setState|dispatch|transition|transaction)\b/i].filter((pattern) => pattern.test(lines)).length;
  const behavioral = Math.min(15, behavioralMatches * 3);
  if (behavioral) signals.push({ type: "behavioral_change", points: behavioral, explanation: `${behavioralMatches} deterministic behavioral pattern${behavioralMatches === 1 ? "" : "s"} found in added lines.` });
  const isTest = TEST_PATH.test(file?.path ?? "");
  if (!isTest && additions + deletions > 0 && !contextSignals.hasTestChanges) signals.push({ type: "missing_tests", points: 8, explanation: "Behavior changed without corresponding test changes." });
  const impact = file && !LOW_VALUE_PATH.test(file.path) && (file.path.split(/[\\/]/).length <= 2 || /index|service|route|layout/i.test(file.path)) ? 6 : 0;
  if (impact) signals.push({ type: "file_impact", points: impact, explanation: "The file appears to be a shared or architectural entry point; repository-wide references are unavailable." });
  if (!contextSignals.contextComplete) signals.push({ type: "incomplete_context", points: 2, explanation: "Context is incomplete; this score may understate risk." });
  const score = Math.max(0, Math.min(100, signals.reduce((total, signal) => total + signal.points, 0)));
  const priority: AttentionPriority = score >= 75 ? "critical" : score >= 50 ? "high" : score >= 20 ? "medium" : "low";
  return { score, priority, signals };
}

export function rankChangedFiles(context: SurfacePullRequestAnalysisInput): RankedAttentionFiles {
  const hasTestChanges = context.changedFiles.some((file) => TEST_PATH.test(file.path));
  const contextSignals = { hasTestChanges, contextComplete: context.completeness.complete, filesTruncated: context.completeness.filesTruncated, patchesTruncated: context.completeness.patchesTruncated };
  const files = context.changedFiles.map((file, index) => {
    const classification = classifyChangedFile(file, context);
    return { ...file, classification, attention: calculateAttentionScore(classification, contextSignals, file), index };
  }).sort((left, right) => right.attention.score - left.attention.score || PRIORITY_RANK[right.attention.priority] - PRIORITY_RANK[left.attention.priority] || left.path.localeCompare(right.path) || left.index - right.index).map(({ index: _index, ...file }) => file);
  return { files, summary: { totalFiles: files.length, highAttentionFiles: files.filter((file) => file.attention.priority === "high" || file.attention.priority === "critical").length, mediumAttentionFiles: files.filter((file) => file.attention.priority === "medium").length, lowAttentionFiles: files.filter((file) => file.attention.priority === "low").length } };
}

export function selectAttentionSurface(rankedFiles: RankedAttentionFiles | RankedAttentionFile[]): AttentionSurface {
  const files = Array.isArray(rankedFiles) ? rankedFiles : rankedFiles.files;
  const attentionFiles = files.filter((file) => file.attention.priority === "critical" || file.attention.priority === "high");
  const secondaryFiles = files.filter((file) => file.attention.priority === "medium");
  const lowRiskFiles = files.filter((file) => file.attention.priority === "low");
  return { attentionFiles, secondaryFiles, lowRiskFiles, compression: { totalFiles: files.length, attentionFiles: attentionFiles.length, reductionPercent: files.length ? Math.round((1 - attentionFiles.length / files.length) * 100) : 0 } };
}

function dedupeSignals(signals: AttentionSignal[]): AttentionSignal[] {
  const map = new Map<string, AttentionSignal>();
  for (const signal of signals) {
    const key = signal.type;
    const existing = map.get(key);
    if (!existing || signal.points > existing.points) {
      map.set(key, signal);
    }
  }
  return Array.from(map.values()).sort((left, right) => right.points - left.points);
}

function normalizePriority(score: number): AttentionPriority {
  if (score >= 75) return "critical";
  if (score >= 50) return "high";
  if (score >= 20) return "medium";
  return "low";
}

export function buildSurfaceAttentionResult(context: SurfacePullRequestAnalysisInput, validationEvidence: Partial<ValidationEvidence> = {}): SurfaceAttentionResult {
  const ranked = rankChangedFiles(context);
  const surface = selectAttentionSurface(ranked);
  const repoContext = buildRepositoryContext(context.repository.fullName, {
    dependencyEdges: extractRepositoryDependencyEdges(context.changedFiles.map((file) => file.path)),
  });
  const evidence = buildValidationEvidence(validationEvidence);
  const interactionGraph = buildChangeInteractionGraph(
    context.changedFiles.map((file) => ({ id: file.path, filePath: file.path, categories: [scorePathSensitivity(file.path, repoContext).classification], signals: [] })),
    repoContext,
  );

  const blastRadius = Object.fromEntries(
    context.changedFiles.map((file) => [file.path, assessBlastRadius(file.path, repoContext)]),
  ) as Record<string, ReturnType<typeof assessBlastRadius>>;

  const rankedFiles = ranked.files.map((file) => {
    const pathSensitivity = scorePathSensitivity(file.path, repoContext);
    const radius = blastRadius[file.path] ?? assessBlastRadius(file.path, repoContext);
    const interactionBoost = interactionGraph.edges.filter((edge) => edge.from === file.path || edge.to === file.path).length * 4;
    const repoSignals: AttentionSignal[] = [
      { type: "repository_path_sensitivity", points: Math.round(radius.score / 10), explanation: `${pathSensitivity.classification} repository classification contributes ${radius.score} blast-radius risk.` },
      { type: "repository_dependency_risk", points: Math.min(16, Math.round(radius.score / 7)), explanation: radius.signals.some((signal) => signal.signal === "dependent_edges") ? "Dependency edges widen the likely blast radius." : "The file has a moderate repository dependency footprint." },
    ];
    const validationPenalty = evidence.test.status === "failed" ? 5 : 0;
    const augmented = Math.min(100, Math.max(0, file.attention.score + Math.min(24, interactionBoost + Math.round(radius.score / 12)) - validationPenalty));
    const mergedSignals = dedupeSignals([...file.attention.signals, ...repoSignals]);
    const priority = normalizePriority(augmented);

    return {
      ...file,
      attention: { score: augmented, priority, signals: mergedSignals },
      repositoryAware: {
        blastRadius: radius,
        classification: pathSensitivity.classification,
        interactionCount: interactionGraph.edges.filter((edge) => edge.from === file.path || edge.to === file.path).length,
      },
    };
  });

  const changeUnits = buildChangeUnits(context).map((unit) => {
    const isDocumentation = Boolean(unit.documentationType && unit.documentationType !== "docs_mixed_or_ambiguous");
    const pathSensitivity = scorePathSensitivity(unit.filePath, repoContext);
    const radius = assessBlastRadius(unit.filePath, repoContext);
    const interactionCount = isDocumentation ? 0 : interactionGraph.edges.filter((edge) => edge.from === unit.id || edge.to === unit.id).length;
    const repoSignals: AttentionSignal[] = [
      { type: "repository_path_sensitivity", points: isDocumentation ? 0 : Math.round(radius.score / 9), explanation: isDocumentation ? "Documentation classification prevents path sensitivity from acting as a standalone promotion signal." : `Repository sensitivity for ${pathSensitivity.classification} raises review attention.` },
      { type: "interaction_risk", points: interactionCount * 6, explanation: interactionCount > 0 ? "Related change units detected in the same repository surface." : "No related repository interaction was detected for this unit." },
    ];
    const structuredSignals = dedupeSignals([
      ...unit.reasons.map((reason, index) => ({ type: `unit_reason_${index + 1}`, points: 4, explanation: reason })),
      ...unit.signals.map((signal) => ({ type: signal, points: 5, explanation: `Change-unit signal: ${signal}` })),
      ...repoSignals,
    ]);
    const score = isDocumentation
      ? unit.score
      : Math.min(100, Math.max(0, unit.score + Math.round(radius.score / 12) + interactionCount * 6));
    const attentionLevel = isDocumentation
      ? unit.documentationDefaultDecision === "must_review"
        ? "critical"
        : unit.documentationDefaultDecision === "review"
          ? "high"
          : unit.documentationDefaultDecision === "skim"
            ? "medium"
            : "low"
      : normalizePriority(score);

    return {
      ...unit,
      attentionLevel,
      confidence: context.completeness.complete ? 0.9 : 0.68,
      scoreSignals: structuredSignals,
      signals: structuredSignals,
      rawSignals: unit.signals,
      repositorySignals: repoSignals,
    } as RankedChangeUnit;
  });

  const compressedSurface = {
    mustReview: changeUnits.filter((unit) => unit.attentionLevel === "critical" || unit.reviewPriority === "must_review"),
    review: changeUnits.filter((unit) => unit.attentionLevel === "high" || unit.reviewPriority === "review"),
    skim: changeUnits.filter((unit) => unit.attentionLevel === "medium" || unit.reviewPriority === "skim"),
    ignore: changeUnits.filter((unit) => unit.attentionLevel === "low" || unit.reviewPriority === "ignore"),
    totalChangeUnits: changeUnits.length,
    attentionCoverage: changeUnits.length ? Math.round(((changeUnits.filter((unit) => unit.attentionLevel === "critical" || unit.attentionLevel === "high").length + changeUnits.filter((unit) => unit.reviewPriority === "must_review" || unit.reviewPriority === "review").length) / changeUnits.length) * 100) : 0,
    compressionRatio: changeUnits.length ? Math.round((1 - (changeUnits.filter((unit) => unit.attentionLevel === "critical" || unit.attentionLevel === "high" || unit.attentionLevel === "medium").length / changeUnits.length)) * 100) : 0,
  };

  const scoreSignals = dedupeSignals(rankedFiles.flatMap((file) => file.attention.signals).sort((left, right) => right.points - left.points));
  const overallAttentionScore = rankedFiles.length ? Math.round(rankedFiles.reduce((sum, file) => sum + file.attention.score, 0) / rankedFiles.length) : 0;
  const overallPriority = normalizePriority(overallAttentionScore);
  const confidence = Math.min(0.99, Math.max(0.4, context.completeness.complete ? 0.92 : 0.74 + (context.completeness.filesOmitted === 0 ? 0.12 : -0.12)));
  const explanations = changeUnits.flatMap((unit) => unit.scoreSignals.map((signal) => `${unit.filePath}: ${signal.explanation}`)).slice(0, 30);
  const evidenceModel = buildEvidenceModel(context, evidence);
  const promotedChangeUnits = changeUnits.filter((unit) => unit.reviewPriority === "must_review" || unit.reviewPriority === "review");
  const reviewDecision: AttentionReviewDecision = promotedChangeUnits.some((unit) => unit.reviewPriority === "must_review" || unit.attentionLevel === "critical")
    ? "must_review"
    : promotedChangeUnits.some((unit) => unit.reviewPriority === "review" || unit.attentionLevel === "high")
      ? "review"
      : changeUnits.some((unit) => unit.reviewPriority === "skim" || unit.attentionLevel === "medium")
        ? "skim"
        : "ignore";
  const riskFactors = Array.from(new Set([
    ...evidenceModel.riskFactors,
    ...changeUnits.flatMap((unit) => unit.rawSignals),
    ...changeUnits.flatMap((unit) => unit.reasons.filter((reason) => /auth|security|dependency|behavior|validation|migration|permission|payment|database/i.test(reason))),
  ])).slice(0, 20);
  const mitigatingFactors = Array.from(new Set([
    ...evidenceModel.mitigatingFactors,
    ...evidenceModel.evidence.filter((item) => item.direction === "decreases_attention").map((item) => item.signal),
  ])).slice(0, 20);
  const repoAwareSignals = Object.entries(blastRadius).flatMap(([filePath, radius]) => radius.signals.map((signal) => ({
    filePath,
    signal: signal.signal,
    explanation: signal.explanation,
  })));
  const dependencySignals = (repoContext.dependencyEdges ?? []).map((edge) => ({
    from: edge.from,
    to: edge.to,
    relationship: edge.relationship,
    strength: edge.strength,
    explanation: edge.explanation,
  }));
  const validationState: "passed" | "failed" | "unknown" = evidence.test.status === "failed" || evidence.build.status === "failed" || evidence.lint.status === "failed"
    ? "failed"
    : evidence.test.status === "passed" || evidence.build.status === "passed" || evidence.lint.status === "passed"
      ? "passed"
      : "unknown";
  const uncertainty = Array.from(new Set([
    ...evidenceModel.uncertainty,
    ...(context.completeness.complete ? [] : ["incomplete_context"]),
    ...(context.completeness.patchesTruncated ? ["patches_truncated"] : []),
    ...(context.completeness.filesTruncated ? ["files_truncated"] : []),
  ])).slice(0, 20);

  return {
    pullRequest: { id: context.pullRequest.id, number: context.pullRequest.number, repositoryFullName: context.pullRequest.repositoryFullName },
    repository: context.repository,
    totalFiles: rankedFiles.length,
    totalAdditions: rankedFiles.reduce((sum, file) => sum + file.additions, 0),
    totalDeletions: rankedFiles.reduce((sum, file) => sum + file.deletions, 0),
    overallAttentionScore,
    overallPriority,
    overallScore: overallAttentionScore,
    priority: overallPriority,
    reviewDecision,
    rankedFiles: rankedFiles,
    attentionFiles: surface.attentionFiles,
    secondaryFiles: surface.secondaryFiles,
    lowRiskFiles: surface.lowRiskFiles,
    scoreSignals,
    compression: surface.compression,
    context: context.completeness,
    confidence,
    evidence: evidenceModel,
    changeUnits,
    promotedChangeUnits: promotedChangeUnits,
    promotedChanges: promotedChangeUnits,
    compressedSurface,
    repositoryAware: {
      context: repoContext,
      blastRadius,
      interactionGraph,
      validationEvidence: evidence,
      confidence,
    },
    repoAwareSignals,
    dependencySignals,
    interactionSignals: interactionGraph.edges,
    validationEvidence: evidence,
    validationState,
    riskFactors,
    mitigatingFactors,
    uncertainty,
    reasoning: null,
    analysisVersion: "v1",
    explanations,
  };
}

export function formatAttentionReport(result: SurfaceAttentionResult): string {
  return result.rankedFiles.map((file) => `${file.path} | ${file.attention.score} | ${file.classification.categories.join(", ") || "uncategorized"} | ${file.attention.priority}\n${file.attention.signals.map((signal) => `  +${signal.points} ${signal.type}: ${signal.explanation}`).join("\n")}`).join("\n");
}