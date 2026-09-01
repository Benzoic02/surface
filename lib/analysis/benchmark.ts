import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { buildSurfaceAttentionResult } from "@/lib/analysis/attention-engine";
import type { SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import { buildReviewDecision, type ReviewDecisionLevel } from "@/lib/analysis/review-decision";

export const BENCHMARK_CATEGORIES = [
  "security", "auth", "api", "backend", "dependency", "configuration", "database",
  "ui", "refactor", "documentation", "tests", "mixed",
] as const;

export type BenchmarkCategory = (typeof BENCHMARK_CATEGORIES)[number];
export const HUMAN_IMPORTANT_DECISIONS: ReviewDecisionLevel[] = ["must_review", "review"];

export type BenchmarkPullRequestRef = {
  owner: string;
  repository: string;
  pullNumber: number;
};

export type BenchmarkHumanPriority = ReviewDecisionLevel;
export type BenchmarkHumanDecision = ReviewDecisionLevel;

export type BenchmarkHumanAssessment = {
  humanPriority?: BenchmarkHumanPriority;
  humanDecision?: BenchmarkHumanDecision;
  reviewerNotes?: string;
};

export type BenchmarkManifestEntry = {
  owner: string;
  repository: string;
  pullNumber: number;
  category: BenchmarkCategory;
  humanPriority?: BenchmarkHumanPriority;
  humanDecision: ReviewDecisionLevel;
  reviewerNotes?: string;
  humanChangeUnits?: BenchmarkHumanChangeUnitLabel[];
};

export type BenchmarkHumanChangeUnitLabel = {
  filePath: string;
  lineStart?: number;
  lineEnd?: number;
  decision: ReviewDecisionLevel;
  reviewerNotes?: string;
};

export type RealBenchmarkUnit = {
  id: string;
  filePath: string;
  lineStart: number;
  lineEnd: number;
  changedLines: number;
  surfaceDecision: ReviewDecisionLevel;
  score: number;
  evidence: string[];
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  repositorySignals: SurfaceAttentionAssessment["changeUnits"][number]["repositorySignals"];
  interactionSignals: SurfaceAttentionAssessment["interactionSignals"];
  explanation: string;
  humanDecision?: ReviewDecisionLevel;
  reviewerNotes?: string;
};

export type RealBenchmarkRecord = {
  owner: string;
  repository: string;
  pullNumber: number;
  title: string;
  category: BenchmarkCategory;
  changedFiles: number;
  changedLines: number;
  surfaceDecision: ReviewDecisionLevel;
  humanDecision: ReviewDecisionLevel;
  reviewerNotes?: string;
  context: SurfaceAttentionAssessment["context"];
  topSurfacedUnits: RealBenchmarkUnit[];
  humanImportantUnits: RealBenchmarkUnit[];
  missedUnits: RealBenchmarkUnit[];
  overPromotedUnits: RealBenchmarkUnit[];
  units: RealBenchmarkUnit[];
  compression: {
    totalChangedLines: number;
    surfacedLines: number;
    surfacedChangeUnits: number;
    attentionCompressionRatio: number;
    percentChangedLinesSurfaced: number;
    percentHumanImportantLinesSurfaced: number | null;
  };
};

export type RealBenchmarkMetrics = {
  prsProcessed: number;
  categories: BenchmarkCategory[];
  decisionAgreement: BenchmarkDecisionAgreement;
  ranking: { recallAt1: number; recallAt3: number; recallAt5: number; recallAt10: number; attentionRankingQuality: number };
  compression: { totalChangedLines: number; surfacedLines: number; surfacedChangeUnits: number; attentionCompressionRatio: number; percentChangedLinesSurfaced: number; percentHumanImportantLinesSurfaced: number | null };
  failureAnalysis: Array<{ category: string; recordIds: string[]; unitIds: string[] }>;
};

export type BenchmarkDecisionAgreement = {
  exactAgreement: number;
  adjacentTierAgreement: number;
  overPromotionRate: number;
  underPromotionRate: number;
  falseNegativeRate: number;
  falsePositiveRate: number;
  totalCompared: number;
};

export type BenchmarkDecisionLabel = {
  decision: ReviewDecisionLevel;
  acceptableDecisionRange?: ReviewDecisionLevel[];
  confidence: number;
  rationale: string;
};

export type BenchmarkChangeUnit = {
  filePath: string;
  additions: number;
  deletions: number;
  expectedDecision: ReviewDecisionLevel;
  score: number;
  riskCategory: string;
  rationale: string;
};

export type BenchmarkCase = {
  id: string;
  repository: string;
  category: string;
  changedFiles: string[];
  changeUnits: BenchmarkChangeUnit[];
  expectedAttentionSurface: string[];
  expectedDecisionTier: ReviewDecisionLevel;
  expectedRiskCategory: string;
  expectedRationale: string;
  validationState: "passed" | "failed" | "unknown";
  contextCompleteness: boolean;
  referenceLabel: BenchmarkDecisionLabel;
};

export type BenchmarkPrediction = {
  caseId: string;
  predictedSurface: string[];
  actualDecision: ReviewDecisionLevel;
  expectedDecision: ReviewDecisionLevel;
  rankedUnits: Array<{ filePath: string; decision: ReviewDecisionLevel; score: number }>;
};

export type BenchmarkMetrics = {
  totalCases: number;
  totalChangeUnits: number;
  promotedUnits: number;
  compressionRatio: number;
  mustReviewRecall: number;
  reviewRecall: number;
  falsePromotionRate: number;
  ignorePrecision: number;
  recall10: number;
  recall20: number;
  recall30: number;
  recall50: number;
  perCategoryMetrics: Record<string, { cases: number; promotedUnits: number; compressionRatio: number; mustReviewRecall: number; reviewRecall: number }>;
  falseNegatives: string[];
  falsePositives: string[];
  calibrationRecommendations: string[];
};

export type BenchmarkReport = {
  generatedAt: string;
  totalCases: number;
  totalChangeUnits: number;
  promotedUnits: number;
  compressionRatio: number;
  mustReviewRecall: number;
  reviewRecall: number;
  falsePromotionRate: number;
  ignorePrecision: number;
  recall10: number;
  recall20: number;
  recall30: number;
  recall50: number;
  perCategoryMetrics: Record<string, { cases: number; promotedUnits: number; compressionRatio: number; mustReviewRecall: number; reviewRecall: number }>;
  falseNegatives: string[];
  falsePositives: string[];
  calibrationRecommendations: string[];
};

export type BenchmarkOutcome = {
  repository: string;
  pullNumber: number;
  title: string;
  author?: string | null;
  url?: string;
  category?: string;
  attentionScore: number;
  priority: string;
  confidence: number;
  topFiles: Array<{ path: string; score: number; priority: string; reasons: string[] }>;
  riskFactors: string[];
  mitigatingFactors: string[];
  uncertainty: string[];
  validation: string[];
  humanAssessment?: BenchmarkHumanAssessment;
};

export function validateBenchmarkManifestEntry(candidate: Partial<BenchmarkManifestEntry>): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!candidate.owner || typeof candidate.owner !== "string" || !/^[A-Za-z0-9_.-]+$/.test(candidate.owner)) {
    errors.push("Manifest owner is required and must be a valid GitHub owner");
  }
  if (!candidate.repository || typeof candidate.repository !== "string" || !/^[A-Za-z0-9_.-]+$/.test(candidate.repository)) {
    errors.push("Manifest repository is required and must be a valid GitHub repository name");
  }
  if (typeof candidate.pullNumber !== "number" || !Number.isInteger(candidate.pullNumber) || candidate.pullNumber < 1) {
    errors.push("Manifest pullNumber must be a positive integer");
  }
  if (!candidate.category || !BENCHMARK_CATEGORIES.includes(candidate.category as BenchmarkCategory)) {
    errors.push(`Manifest category must be one of: ${BENCHMARK_CATEGORIES.join(", ")}`);
  }
  if (!candidate.humanDecision || !["must_review", "review", "skim", "ignore"].includes(candidate.humanDecision)) {
    errors.push("Manifest humanDecision is required and must be a valid decision tier");
  }
  if (candidate.humanPriority && !["must_review", "review", "skim", "ignore"].includes(candidate.humanPriority)) {
    errors.push("Manifest humanPriority must be a valid decision tier when supplied");
  }
  for (const unit of candidate.humanChangeUnits ?? []) {
    if (!unit || typeof unit.filePath !== "string" || unit.filePath.trim().length === 0 || !["must_review", "review", "skim", "ignore"].includes(unit.decision)) {
      errors.push("Each human change-unit label requires a filePath and valid decision tier");
      break;
    }
  }

  return { valid: errors.length === 0, errors };
}

function isReviewRelevant(decision: ReviewDecisionLevel): boolean {
  return HUMAN_IMPORTANT_DECISIONS.includes(decision);
}

function changedLines(unit: { additions: number; deletions: number }): number {
  return Math.max(0, unit.additions) + Math.max(0, unit.deletions);
}

function matchingHumanLabel(unit: { filePath: string; startLine?: number; endLine?: number }, labels: BenchmarkHumanChangeUnitLabel[]): BenchmarkHumanChangeUnitLabel | undefined {
  return labels.find((label) => label.filePath === unit.filePath &&
    (label.lineStart === undefined || (unit.endLine ?? unit.startLine ?? 1) >= label.lineStart) &&
    (label.lineEnd === undefined || (unit.startLine ?? 1) <= label.lineEnd));
}

export function buildRealBenchmarkRecord(context: SurfacePullRequestAnalysisInput, manifest: BenchmarkManifestEntry): RealBenchmarkRecord {
  const assessment = buildSurfaceAttentionResult(context);
  const review = buildReviewDecision(assessment);
  const decisions = new Map(review.unitDecisions.map((decision) => [decision.changeUnitId, decision]));
  const units = assessment.changeUnits.map((unit) => {
    const decision = decisions.get(unit.id);
    const label = matchingHumanLabel(unit, manifest.humanChangeUnits ?? []);
    const interactionSignals = assessment.interactionSignals.filter((signal) => signal.from === unit.id || signal.to === unit.id);
    return {
      id: unit.id,
      filePath: unit.filePath,
      lineStart: unit.startLine ?? 1,
      lineEnd: unit.endLine ?? unit.startLine ?? 1,
      changedLines: changedLines(unit),
      surfaceDecision: decision?.decision ?? "ignore",
      score: decision?.score ?? unit.score,
      evidence: decision?.evidenceIds ?? [],
      riskFactors: decision?.riskFactors ?? [],
      mitigatingFactors: decision?.mitigatingFactors ?? [],
      uncertainty: decision?.uncertainty ?? [],
      repositorySignals: unit.repositorySignals,
      interactionSignals,
      explanation: decision?.conciseReason ?? unit.reasons.join(" "),
      humanDecision: label?.decision,
      reviewerNotes: label?.reviewerNotes,
    } satisfies RealBenchmarkUnit;
  });
  const surfacedUnits = units.filter((unit) => isReviewRelevant(unit.surfaceDecision));
  const humanImportantUnits = units.filter((unit) => unit.humanDecision !== undefined && isReviewRelevant(unit.humanDecision));
  const surfacedLines = surfacedUnits.reduce((total, unit) => total + unit.changedLines, 0);
  const totalChangedLines = Math.max(context.pullRequest.additions + context.pullRequest.deletions, units.reduce((total, unit) => total + unit.changedLines, 0));
  const humanImportantLines = humanImportantUnits.reduce((total, unit) => total + unit.changedLines, 0);
  const surfacedHumanImportantLines = humanImportantUnits.filter((unit) => isReviewRelevant(unit.surfaceDecision)).reduce((total, unit) => total + unit.changedLines, 0);
  return {
    owner: manifest.owner,
    repository: manifest.repository,
    pullNumber: manifest.pullNumber,
    title: context.pullRequest.title,
    category: manifest.category,
    changedFiles: context.changedFiles.length,
    changedLines: totalChangedLines,
    surfaceDecision: review.prDecision.overallDecision,
    humanDecision: manifest.humanDecision,
    reviewerNotes: manifest.reviewerNotes,
    context: assessment.context,
    topSurfacedUnits: surfacedUnits.slice(0, 10),
    humanImportantUnits,
    missedUnits: humanImportantUnits.filter((unit) => !isReviewRelevant(unit.surfaceDecision)),
    overPromotedUnits: units.filter((unit) => isReviewRelevant(unit.surfaceDecision) && unit.humanDecision !== undefined && !isReviewRelevant(unit.humanDecision)),
    units,
    compression: {
      totalChangedLines,
      surfacedLines,
      surfacedChangeUnits: surfacedUnits.length,
      attentionCompressionRatio: totalChangedLines === 0 ? 0 : surfacedLines / totalChangedLines,
      percentChangedLinesSurfaced: totalChangedLines === 0 ? 0 : (surfacedLines / totalChangedLines) * 100,
      percentHumanImportantLinesSurfaced: humanImportantLines === 0 ? null : (surfacedHumanImportantLines / humanImportantLines) * 100,
    },
  };
}

function failureCategories(record: RealBenchmarkRecord, unit: RealBenchmarkUnit): string[] {
  const text = [record.category, unit.filePath, ...unit.riskFactors, ...unit.uncertainty, ...unit.repositorySignals.map((signal) => signal.explanation), ...unit.interactionSignals.map((signal) => signal.reason)].join(" ").toLowerCase();
  const categories: Array<[string, RegExp]> = [
    ["indirect dependency impact", /dependency|shared|package/], ["cross-file interaction", /interaction|dependent/],
    ["database impact", /database|migration|schema|sql/], ["API contract impact", /api|route|schema|contract/],
    ["authentication/security", /auth|security|token|permission|oauth|session/], ["configuration", /config|environment/],
    ["missing tests", /missing_tests|test/], ["incomplete context", /incomplete|missing_patch|binary/],
    ["generated files", /generated|dist|build/], ["dependency metadata", /package\.json|lock/],
    ["documentation", /documentation|readme|\.md/], ["UI-only changes", /ui|component|\.css|\.tsx/],
  ];
  return categories.filter(([, pattern]) => pattern.test(text)).map(([category]) => category);
}

export function calculateRealBenchmarkMetrics(records: RealBenchmarkRecord[]): RealBenchmarkMetrics {
  const decisions = records.map((record) => ({ surfaceDecision: record.surfaceDecision, humanDecision: record.humanDecision }));
  const allLabeledUnits = records.flatMap((record) => record.units.filter((unit) => unit.humanDecision !== undefined));
  const recallAt = (k: number) => records.length === 0 ? 0 : records.reduce((total, record) => total + calculateRecallAtK(record.humanImportantUnits.map((unit) => unit.id), record.units.slice().sort((left, right) => right.score - left.score).map((unit) => unit.id), k), 0) / records.length;
  const totalChangedLines = records.reduce((total, record) => total + record.compression.totalChangedLines, 0);
  const surfacedLines = records.reduce((total, record) => total + record.compression.surfacedLines, 0);
  const humanImportantLines = allLabeledUnits.filter((unit) => isReviewRelevant(unit.humanDecision!)).reduce((total, unit) => total + unit.changedLines, 0);
  const surfacedHumanImportantLines = allLabeledUnits.filter((unit) => isReviewRelevant(unit.humanDecision!) && isReviewRelevant(unit.surfaceDecision)).reduce((total, unit) => total + unit.changedLines, 0);
  const failureGroups = new Map<string, { recordIds: string[]; unitIds: string[] }>();
  for (const record of records) for (const unit of [...record.missedUnits, ...record.overPromotedUnits]) for (const category of failureCategories(record, unit)) {
    const group = failureGroups.get(category) ?? { recordIds: [], unitIds: [] };
    group.recordIds.push(`${record.owner}/${record.repository}#${record.pullNumber}`);
    group.unitIds.push(unit.id);
    failureGroups.set(category, group);
  }
  return {
    prsProcessed: records.length,
    categories: Array.from(new Set(records.map((record) => record.category))),
    decisionAgreement: calculateDecisionAgreement(decisions),
    ranking: {
      recallAt1: recallAt(1), recallAt3: recallAt(3), recallAt5: recallAt(5), recallAt10: recallAt(10),
      attentionRankingQuality: records.length === 0 ? 0 : records.reduce((total, record) => total + calculateRankingQuality(record.humanImportantUnits.map((unit) => unit.id), record.units.slice().sort((left, right) => right.score - left.score).map((unit) => unit.id)), 0) / records.length,
    },
    compression: {
      totalChangedLines, surfacedLines, surfacedChangeUnits: records.reduce((total, record) => total + record.compression.surfacedChangeUnits, 0),
      attentionCompressionRatio: totalChangedLines === 0 ? 0 : surfacedLines / totalChangedLines,
      percentChangedLinesSurfaced: totalChangedLines === 0 ? 0 : (surfacedLines / totalChangedLines) * 100,
      percentHumanImportantLinesSurfaced: humanImportantLines === 0 ? null : (surfacedHumanImportantLines / humanImportantLines) * 100,
    },
    failureAnalysis: Array.from(failureGroups.entries()).map(([category, value]) => ({ category, recordIds: Array.from(new Set(value.recordIds)), unitIds: Array.from(new Set(value.unitIds)) })),
  };
}

export function validateBenchmarkCase(candidate: Partial<BenchmarkCase>): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!candidate.id || typeof candidate.id !== "string" || candidate.id.trim().length === 0) {
    errors.push("Benchmark case id is required");
  }
  if (!candidate.repository || typeof candidate.repository !== "string" || candidate.repository.trim().length === 0) {
    errors.push("Repository identifier is required");
  }
  if (!candidate.category || typeof candidate.category !== "string" || candidate.category.trim().length === 0) {
    errors.push("Category is required");
  }
  if (!Array.isArray(candidate.changedFiles) || candidate.changedFiles.length === 0) {
    errors.push("At least one changed file is required");
  }
  if (!Array.isArray(candidate.changeUnits) || candidate.changeUnits.length === 0) {
    errors.push("At least one change unit is required");
  }
  if (!Array.isArray(candidate.expectedAttentionSurface) || candidate.expectedAttentionSurface.length === 0) {
    errors.push("Expected attention surface is required");
  }
  if (!candidate.expectedDecisionTier || !["must_review", "review", "skim", "ignore"].includes(candidate.expectedDecisionTier)) {
    errors.push("Expected decision tier is invalid");
  }
  if (!candidate.expectedRiskCategory || typeof candidate.expectedRiskCategory !== "string") {
    errors.push("Expected risk category is required");
  }
  if (!candidate.expectedRationale || typeof candidate.expectedRationale !== "string" || candidate.expectedRationale.trim().length === 0) {
    errors.push("Expected rationale is required");
  }
  if (!candidate.referenceLabel || !candidate.referenceLabel.decision || !["must_review", "review", "skim", "ignore"].includes(candidate.referenceLabel.decision)) {
    errors.push("Reference label decision is invalid");
  }
  if (candidate.referenceLabel && typeof candidate.referenceLabel.confidence !== "number") {
    errors.push("Reference label confidence must be numeric");
  }

  return { valid: errors.length === 0, errors };
}

export function buildSyntheticBenchmarkCases(): BenchmarkCase[] {
  return [
    {
      id: "security-auth-001",
      repository: "acme/auth-service",
      category: "security",
      changedFiles: ["src/auth/session.ts", "src/middleware/auth.ts"],
      changeUnits: [
        { filePath: "src/auth/session.ts", additions: 12, deletions: 4, expectedDecision: "must_review", score: 96, riskCategory: "authentication", rationale: "Session validation changed in an auth-critical path." },
        { filePath: "src/middleware/auth.ts", additions: 8, deletions: 2, expectedDecision: "must_review", score: 90, riskCategory: "authorization", rationale: "Middleware permission checks changed." },
      ],
      expectedAttentionSurface: ["src/auth/session.ts", "src/middleware/auth.ts"],
      expectedDecisionTier: "must_review",
      expectedRiskCategory: "security",
      expectedRationale: "Both files change authentication and authorization behavior in a sensitive path.",
      validationState: "unknown",
      contextCompleteness: true,
      referenceLabel: { decision: "must_review", confidence: 0.95, rationale: "Critical auth and permission logic changed in a runtime path." },
    },
    {
      id: "api-contract-002",
      repository: "acme/api-gateway",
      category: "api_behavior",
      changedFiles: ["src/api/route.ts", "src/api/schema.ts"],
      changeUnits: [
        { filePath: "src/api/route.ts", additions: 14, deletions: 3, expectedDecision: "review", score: 76, riskCategory: "api", rationale: "Endpoint behavior and validation path changed." },
        { filePath: "src/api/schema.ts", additions: 6, deletions: 2, expectedDecision: "review", score: 68, riskCategory: "schema", rationale: "Request/response schema validation changed." },
      ],
      expectedAttentionSurface: ["src/api/route.ts", "src/api/schema.ts"],
      expectedDecisionTier: "review",
      expectedRiskCategory: "correctness",
      expectedRationale: "API contracts changed and can affect callers.",
      validationState: "passed",
      contextCompleteness: true,
      referenceLabel: { decision: "review", confidence: 0.82, rationale: "The behavior is user-visible and compatibility-sensitive." },
    },
    {
      id: "database-migration-003",
      repository: "acme/data-layer",
      category: "database",
      changedFiles: ["db/migrations/20260822_add_index.sql", "src/repository/query.ts"],
      changeUnits: [
        { filePath: "db/migrations/20260822_add_index.sql", additions: 22, deletions: 1, expectedDecision: "must_review", score: 92, riskCategory: "database", rationale: "Schema migration can impact data integrity." },
        { filePath: "src/repository/query.ts", additions: 9, deletions: 3, expectedDecision: "review", score: 71, riskCategory: "query_behavior", rationale: "Query semantics changed in a data path." },
      ],
      expectedAttentionSurface: ["db/migrations/20260822_add_index.sql", "src/repository/query.ts"],
      expectedDecisionTier: "must_review",
      expectedRiskCategory: "data_integrity",
      expectedRationale: "Migration and query behavior changes can affect production data and query semantics.",
      validationState: "unknown",
      contextCompleteness: true,
      referenceLabel: { decision: "must_review", confidence: 0.9, rationale: "Database changes can have high blast radius and irreversible effects." },
    },
    {
      id: "shared-infra-004",
      repository: "acme/platform",
      category: "shared_infrastructure",
      changedFiles: ["src/shared/config.ts", "src/shared/util.ts"],
      changeUnits: [
        { filePath: "src/shared/config.ts", additions: 15, deletions: 4, expectedDecision: "review", score: 79, riskCategory: "configuration", rationale: "Shared configuration change can affect many callers." },
        { filePath: "src/shared/util.ts", additions: 8, deletions: 2, expectedDecision: "review", score: 63, riskCategory: "shared_util", rationale: "Core utility logic changed in a widely used path." },
      ],
      expectedAttentionSurface: ["src/shared/config.ts", "src/shared/util.ts"],
      expectedDecisionTier: "review",
      expectedRiskCategory: "compatibility",
      expectedRationale: "Shared infrastructure changes have broad blast radius and require coordination.",
      validationState: "passed",
      contextCompleteness: true,
      referenceLabel: { decision: "review", confidence: 0.8, rationale: "High blast-radius files require human review even when validation is green." },
    },
    {
      id: "dependencies-005",
      repository: "acme/webapp",
      category: "dependencies",
      changedFiles: ["package.json", "package-lock.json"],
      changeUnits: [
        { filePath: "package.json", additions: 4, deletions: 2, expectedDecision: "review", score: 70, riskCategory: "dependency_upgrade", rationale: "Dependency update changed resolved package versions." },
        { filePath: "package-lock.json", additions: 120, deletions: 60, expectedDecision: "ignore", score: 10, riskCategory: "lockfile", rationale: "Lockfile churn is mechanical and low-value for human review." },
      ],
      expectedAttentionSurface: ["package.json"],
      expectedDecisionTier: "review",
      expectedRiskCategory: "dependency",
      expectedRationale: "The package manifest is the actionable change; lockfile churn is largely mechanical.",
      validationState: "passed",
      contextCompleteness: true,
      referenceLabel: { decision: "review", confidence: 0.75, rationale: "Manifest changes matter; lockfile churn alone should not be promoted." },
    },
    {
      id: "docs-generated-006",
      repository: "acme/docs",
      category: "large_low_risk_changes",
      changedFiles: ["README.md", "docs/guide.md", "dist/bundle.js"],
      changeUnits: [
        { filePath: "README.md", additions: 40, deletions: 20, expectedDecision: "ignore", score: 8, riskCategory: "documentation", rationale: "Documentation text changed only." },
        { filePath: "docs/guide.md", additions: 20, deletions: 10, expectedDecision: "ignore", score: 5, riskCategory: "docs", rationale: "Guide-only content changed." },
        { filePath: "dist/bundle.js", additions: 90, deletions: 60, expectedDecision: "ignore", score: 6, riskCategory: "generated", rationale: "Generated artifact is low-value for deep review." },
      ],
      expectedAttentionSurface: [],
      expectedDecisionTier: "ignore",
      expectedRiskCategory: "maintainability",
      expectedRationale: "The changes are doc and generated output, not runtime logic.",
      validationState: "passed",
      contextCompleteness: true,
      referenceLabel: { decision: "ignore", confidence: 0.88, rationale: "Low-risk documentation and generated artifacts should not receive deep review." },
    },
    {
      id: "small-high-risk-007",
      repository: "acme/permissions",
      category: "small_high_risk_changes",
      changedFiles: ["src/permissions/check.ts"],
      changeUnits: [
        { filePath: "src/permissions/check.ts", additions: 1, deletions: 1, expectedDecision: "must_review", score: 91, riskCategory: "authorization", rationale: "One-line permission condition change is high-impact despite small diff size." },
      ],
      expectedAttentionSurface: ["src/permissions/check.ts"],
      expectedDecisionTier: "must_review",
      expectedRiskCategory: "security",
      expectedRationale: "A one-line authorization gate is high risk because it changes access control semantics.",
      validationState: "unknown",
      contextCompleteness: true,
      referenceLabel: { decision: "must_review", confidence: 0.94, rationale: "Small diffs can be security critical when the change touches access checks." },
    },
    {
      id: "mixed-pr-008",
      repository: "acme/service",
      category: "mixed_prs",
      changedFiles: ["src/auth/session.ts", "src/shared/serialize.ts", "src/feature.ts", "README.md"],
      changeUnits: [
        { filePath: "src/auth/session.ts", additions: 12, deletions: 4, expectedDecision: "must_review", score: 95, riskCategory: "security", rationale: "Auth/session logic changed." },
        { filePath: "src/shared/serialize.ts", additions: 10, deletions: 2, expectedDecision: "review", score: 68, riskCategory: "shared_infra", rationale: "Shared serializer behavior is broad but not necessarily privileged." },
        { filePath: "src/feature.ts", additions: 8, deletions: 2, expectedDecision: "review", score: 52, riskCategory: "behavior", rationale: "Behavioral control flow changed and needs attention." },
        { filePath: "README.md", additions: 5, deletions: 2, expectedDecision: "ignore", score: 6, riskCategory: "documentation", rationale: "Docs-only update." },
      ],
      expectedAttentionSurface: ["src/auth/session.ts", "src/shared/serialize.ts", "src/feature.ts"],
      expectedDecisionTier: "must_review",
      expectedRiskCategory: "security",
      expectedRationale: "The PR mixes high-risk auth with supporting changes and a docs-only edit; the PR should be compressed to the dangerous subset.",
      validationState: "unknown",
      contextCompleteness: true,
      referenceLabel: { decision: "must_review", acceptableDecisionRange: ["must_review", "review"], confidence: 0.8, rationale: "The PR is mixed, but the auth change is clearly in scope for deep review." },
    },
  ];
}

export function calculateDecisionAgreement(surfaceDecisions: Array<{ surfaceDecision: ReviewDecisionLevel; humanDecision: ReviewDecisionLevel }>): BenchmarkDecisionAgreement {
  const totalCompared = surfaceDecisions.length;
  if (totalCompared === 0) {
    return {
      exactAgreement: 1,
      adjacentTierAgreement: 1,
      overPromotionRate: 0,
      underPromotionRate: 0,
      falseNegativeRate: 0,
      falsePositiveRate: 0,
      totalCompared: 0,
    };
  }

  const rankMap: Record<ReviewDecisionLevel, number> = { must_review: 4, review: 3, skim: 2, ignore: 1 };
  let exactMatches = 0;
  let adjacentMatches = 0;
  let overPromotions = 0;
  let underPromotions = 0;
  let falseNegatives = 0;
  let falsePositives = 0;
  let humanReviewRelevant = 0;
  let surfaceReviewRelevant = 0;

  for (const comparison of surfaceDecisions) {
    const { surfaceDecision, humanDecision } = comparison;
    if (surfaceDecision === humanDecision) exactMatches += 1;
    if (Math.abs(rankMap[surfaceDecision] - rankMap[humanDecision]) <= 1) adjacentMatches += 1;
    if ((surfaceDecision === "review" || surfaceDecision === "must_review") && (humanDecision === "skim" || humanDecision === "ignore")) {
      overPromotions += 1;
      falsePositives += 1;
    }
    if ((surfaceDecision === "skim" || surfaceDecision === "ignore") && (humanDecision === "review" || humanDecision === "must_review")) {
      underPromotions += 1;
      falseNegatives += 1;
    }
    if (humanDecision === "review" || humanDecision === "must_review") humanReviewRelevant += 1;
    if (surfaceDecision === "review" || surfaceDecision === "must_review") surfaceReviewRelevant += 1;
  }

  return {
    exactAgreement: exactMatches / totalCompared,
    adjacentTierAgreement: adjacentMatches / totalCompared,
    overPromotionRate: overPromotions / totalCompared,
    underPromotionRate: underPromotions / totalCompared,
    falseNegativeRate: humanReviewRelevant === 0 ? 0 : falseNegatives / humanReviewRelevant,
    falsePositiveRate: surfaceReviewRelevant === 0 ? 0 : falsePositives / surfaceReviewRelevant,
    totalCompared,
  };
}

export function calculateRecallAtK(expected: string[], ranked: string[], k: number): number {
  if (expected.length === 0) return 1;
  if (k <= 0) return 0;
  const threshold = Math.min(ranked.length, k);
  const window = ranked.slice(0, threshold);
  const hits = expected.filter((item) => window.includes(item)).length;
  return hits / expected.length;
}

export function detectFalsePositives(expected: string[], predicted: string[]): string[] {
  return predicted.filter((item) => !expected.includes(item));
}

export function detectFalseNegatives(expected: string[], predicted: string[]): string[] {
  return expected.filter((item) => !predicted.includes(item));
}

export function calculateRankingQuality(expected: string[], actual: string[]): number {
  if (expected.length === 0) return 1;
  const actualIndex = new Map(actual.map((item, index) => [item, index]));
  const quality = expected.reduce((total, item, index) => {
    const actualPosition = actualIndex.get(item);
    if (actualPosition === undefined) return total;
    const distance = Math.abs(actualPosition - index);
    return total + 1 / (1 + distance);
  }, 0);
  return quality / expected.length;
}

export function calculateBenchmarkMetrics(cases: BenchmarkCase[], predictions: BenchmarkPrediction[] = []): BenchmarkMetrics {
  const observedCaseCount = predictions.length > 0 ? predictions.length : cases.length;
  const predictionMap = new Map(predictions.map((prediction) => [prediction.caseId, prediction]));
  const perCategoryMetrics: Record<string, { cases: number; promotedUnits: number; compressionRatio: number; mustReviewRecall: number; reviewRecall: number }> = {};
  let totalChangeUnits = 0;
  let promotedUnits = 0;
  let mustReviewHits = 0;
  let mustReviewTotal = 0;
  let reviewHits = 0;
  let reviewTotal = 0;
  const falseNegatives: string[] = [];
  const falsePositives: string[] = [];

  for (const benchmarkCase of cases) {
    totalChangeUnits += benchmarkCase.changeUnits.length;
    promotedUnits += benchmarkCase.expectedAttentionSurface.length;
    const expectedMustReview = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "must_review").length;
    const expectedReview = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "review").length;
    mustReviewTotal += expectedMustReview;
    reviewTotal += expectedMustReview + expectedReview;

    const prediction = predictionMap.get(benchmarkCase.id);
    if (prediction) {
      const predictedSet = new Set(prediction.predictedSurface);
      const expectedSet = new Set(benchmarkCase.expectedAttentionSurface);
      const expectedMustReviewFiles = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "must_review").map((unit) => unit.filePath);
      const reviewRelevantFiles = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "must_review" || unit.expectedDecision === "review").map((unit) => unit.filePath);
      mustReviewHits += expectedMustReviewFiles.filter((file) => predictedSet.has(file)).length;
      reviewHits += reviewRelevantFiles.filter((file) => predictedSet.has(file)).length;
      falseNegatives.push(...detectFalseNegatives(Array.from(expectedSet), Array.from(predictedSet)).map((file) => `${benchmarkCase.id}:${file}`));
      falsePositives.push(...detectFalsePositives(Array.from(expectedSet), Array.from(predictedSet)).map((file) => `${benchmarkCase.id}:${file}`));
    }

    const category = benchmarkCase.category;
    if (!perCategoryMetrics[category]) {
      perCategoryMetrics[category] = { cases: 0, promotedUnits: 0, compressionRatio: 0, mustReviewRecall: 0, reviewRecall: 0 };
    }
    perCategoryMetrics[category].cases += 1;
    perCategoryMetrics[category].promotedUnits += benchmarkCase.expectedAttentionSurface.length;
  }

  const compressionRatio = totalChangeUnits === 0 ? 0 : promotedUnits / totalChangeUnits;
  const mustReviewRecall = mustReviewTotal === 0 ? 1 : mustReviewHits / mustReviewTotal;
  const reviewRecall = reviewTotal === 0 ? 1 : reviewHits / reviewTotal;
  const falsePromotionRate = totalChangeUnits === 0 ? 0 : falsePositives.length / totalChangeUnits;
  const ignorePrecision = cases.length === 0 ? 1 : cases.filter((benchmarkCase) => benchmarkCase.expectedDecisionTier === "ignore" && benchmarkCase.expectedAttentionSurface.length === 0).length / Math.max(1, cases.filter((benchmarkCase) => benchmarkCase.expectedDecisionTier === "ignore").length);

  const recall10 = cases.length === 0 ? 1 : cases.reduce((sum, benchmarkCase) => sum + calculateRecallAtK(benchmarkCase.expectedAttentionSurface, benchmarkCase.changeUnits.map((unit) => unit.filePath), 10), 0) / cases.length;
  const recall20 = cases.length === 0 ? 1 : cases.reduce((sum, benchmarkCase) => sum + calculateRecallAtK(benchmarkCase.expectedAttentionSurface, benchmarkCase.changeUnits.map((unit) => unit.filePath), 20), 0) / cases.length;
  const recall30 = cases.length === 0 ? 1 : cases.reduce((sum, benchmarkCase) => sum + calculateRecallAtK(benchmarkCase.expectedAttentionSurface, benchmarkCase.changeUnits.map((unit) => unit.filePath), 30), 0) / cases.length;
  const recall50 = cases.length === 0 ? 1 : cases.reduce((sum, benchmarkCase) => sum + calculateRecallAtK(benchmarkCase.expectedAttentionSurface, benchmarkCase.changeUnits.map((unit) => unit.filePath), 50), 0) / cases.length;

  for (const [category, values] of Object.entries(perCategoryMetrics)) {
    const categoryCases = cases.filter((benchmarkCase) => benchmarkCase.category === category);
    const totalCategoryUnits = categoryCases.reduce((sum, benchmarkCase) => sum + benchmarkCase.changeUnits.length, 0);
    const expectedPromoted = categoryCases.reduce((sum, benchmarkCase) => sum + benchmarkCase.expectedAttentionSurface.length, 0);
    values.compressionRatio = totalCategoryUnits === 0 ? 0 : expectedPromoted / totalCategoryUnits;
    values.mustReviewRecall = categoryCases.length === 0 ? 1 : categoryCases.reduce((sum, benchmarkCase) => {
      const predicted = predictionMap.get(benchmarkCase.id)?.predictedSurface ?? benchmarkCase.expectedAttentionSurface;
      const expectedMustReviewFiles = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "must_review").map((unit) => unit.filePath);
      return sum + (expectedMustReviewFiles.length === 0 ? 1 : expectedMustReviewFiles.filter((file) => predicted.includes(file)).length / expectedMustReviewFiles.length);
    }, 0) / categoryCases.length;
    values.reviewRecall = categoryCases.length === 0 ? 1 : categoryCases.reduce((sum, benchmarkCase) => {
      const predicted = predictionMap.get(benchmarkCase.id)?.predictedSurface ?? benchmarkCase.expectedAttentionSurface;
      const reviewRelevant = benchmarkCase.changeUnits.filter((unit) => unit.expectedDecision === "must_review" || unit.expectedDecision === "review").map((unit) => unit.filePath);
      return sum + (reviewRelevant.length === 0 ? 1 : reviewRelevant.filter((file) => predicted.includes(file)).length / reviewRelevant.length);
    }, 0) / categoryCases.length;
  }

  return {
    totalCases: observedCaseCount,
    totalChangeUnits,
    promotedUnits,
    compressionRatio,
    mustReviewRecall,
    reviewRecall,
    falsePromotionRate,
    ignorePrecision,
    recall10,
    recall20,
    recall30,
    recall50,
    perCategoryMetrics,
    falseNegatives: Array.from(new Set(falseNegatives)),
    falsePositives: Array.from(new Set(falsePositives)),
    calibrationRecommendations: [
      "Keep must-review escalation for auth, credential, and security-sensitive control-flow changes.",
      "Review shared dependency and API contract changes only when the blast radius is demonstrably wider than the local diff.",
      "Do not promote documentation or generated artifacts unless the benchmark shows a material runtime risk.",
    ],
  };
}

export function buildBenchmarkReport(cases: BenchmarkCase[], predictions: BenchmarkPrediction[] = []): BenchmarkReport {
  const metrics = calculateBenchmarkMetrics(cases, predictions);
  return {
    generatedAt: new Date().toISOString(),
    totalCases: metrics.totalCases,
    totalChangeUnits: metrics.totalChangeUnits,
    promotedUnits: metrics.promotedUnits,
    compressionRatio: metrics.compressionRatio,
    mustReviewRecall: metrics.mustReviewRecall,
    reviewRecall: metrics.reviewRecall,
    falsePromotionRate: metrics.falsePromotionRate,
    ignorePrecision: metrics.ignorePrecision,
    recall10: metrics.recall10,
    recall20: metrics.recall20,
    recall30: metrics.recall30,
    recall50: metrics.recall50,
    perCategoryMetrics: metrics.perCategoryMetrics,
    falseNegatives: metrics.falseNegatives,
    falsePositives: metrics.falsePositives,
    calibrationRecommendations: metrics.calibrationRecommendations,
  };
}

export function evaluateBenchmarkPullRequest(context: SurfacePullRequestAnalysisInput, options?: { category?: string; humanAssessment?: BenchmarkHumanAssessment }): BenchmarkOutcome {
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
    category: options?.category,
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
    humanAssessment: options?.humanAssessment,
  };
}

export type BenchmarkReportLegacy = {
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

export function buildLegacyBenchmarkReport(items: BenchmarkOutcome[]): BenchmarkReportLegacy {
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
