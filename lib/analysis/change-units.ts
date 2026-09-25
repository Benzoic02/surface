import type { SurfaceAnalysisFile, SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import {
  classifyDocumentationChange,
  type DocumentationDiffType,
  type DocumentationDecision,
} from "@/lib/analysis/documentation";

export type ChangeSignal =
  | "security_sensitive"
  | "auth_sensitive"
  | "data_access"
  | "api_contract"
  | "state_transition"
  | "error_handling"
  | "dependency_change"
  | "infrastructure_change"
  | "configuration_change"
  | "large_change"
  | "small_but_sensitive"
  | "test_change"
  | "documentation_only"
  | "formatting_only"
  | "incomplete_context"
  | "binary_file";

export type ChangeType = "added" | "modified" | "deleted" | "renamed" | "binary";
export type ReviewPriority = "must_review" | "review" | "skim" | "ignore";

export type ChangeUnit = {
  id: string;
  filePath: string;
  previousFilePath?: string;
  hunkHeader?: string;
  startLine?: number;
  endLine?: number;
  additions: number;
  deletions: number;
  patch: string;
  changeType: ChangeType;
  signals: ChangeSignal[];
  categories: string[];
  reviewPriority: ReviewPriority;
  score: number;
  reasons: string[];
  documentationType?: DocumentationDiffType;
  documentationDefaultDecision?: DocumentationDecision;
  documentationSignals?: string[];
  documentationEvidence?: string[];
  documentationRelatedFiles?: string[];
  documentationHasContradiction?: boolean;
};

export type RepositoryContext = {
  defaultBranch?: string;
  language?: string[];
  sensitivePaths?: string[];
  testPaths?: string[];
  generatedPaths?: string[];
  configPaths?: string[];
  codeOwners?: CodeOwnerRule[];
};

export type CodeOwnerRule = {
  path: string;
  owners: string[];
};

export type CheckContext = {
  requiredChecks?: Check[];
  failedChecks?: Check[];
  pendingChecks?: Check[];
  coverageDelta?: number;
  codeScanningAlerts?: number;
};

export type Check = {
  name: string;
  status: "success" | "failed" | "pending";
};

const LOW_SENSITIVITY_PATHS = ["docs/", "README", "tests/", "fixtures/", "storybook/"];
const HIGH_SENSITIVITY_PATHS = ["auth/", "authentication/", "authorization/", "security/", "middleware/", "permissions/", "payments/", "billing/", "checkout/", "database/", "migrations/", "infra/", "deployment/", ".github/"];
const MEDIUM_SENSITIVITY_PATHS = ["api/", "routes/", "services/", "shared/", "config/"];
const DEPENDENCY_PATHS = ["package.json", "package-lock", "yarn.lock", "pnpm-lock", "requirements.txt", "poetry.lock", "go.mod", "gemfile"];

function normalizedPath(filePath: string): string {
  return filePath.replace(/\\/g, "/").toLowerCase();
}

function parseUnifiedDiffPatch(patch: string | null, filePath: string, previousFilePath?: string): ChangeUnit[] {
  if (!patch || patch.trim() === "") {
    return [{
      id: `${filePath}:empty`,
      filePath,
      previousFilePath,
      additions: 0,
      deletions: 0,
      patch: "",
      changeType: "modified",
      signals: ["incomplete_context"],
      categories: ["incomplete"],
      reviewPriority: "ignore",
      score: 0,
      reasons: ["Patch data is missing or empty."],
    }];
  }

  const parts = patch.split(/^@@/m).filter(Boolean);
  if (parts.length === 0) {
    return [{
      id: `${filePath}:unparsed`,
      filePath,
      previousFilePath,
      additions: 0,
      deletions: 0,
      patch,
      changeType: "modified",
      signals: ["incomplete_context"],
      categories: ["incomplete"],
      reviewPriority: "ignore",
      score: 0,
      reasons: ["Patch structure is malformed or incomplete."],
    }];
  }

  return parts.map((part, index) => {
    const hunkHeader = part.split("\n", 1)[0]?.trim() ?? "";
    const lines = part.split("\n").slice(1);
    let additions = 0;
    let deletions = 0;
    let startLine: number | undefined;
    let endLine: number | undefined;
    const match = hunkHeader.match(/-(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);
    if (match) {
      startLine = Number(match[3]);
      endLine = Number(match[3]) + (Number(match[4] ?? "1") - 1);
    }

    const changedLines = lines.filter((line) => line.startsWith("+") || line.startsWith("-"));
    for (const line of changedLines) {
      if (line.startsWith("+")) {
        if (!line.startsWith("+++")) additions += 1;
      } else if (line.startsWith("-")) {
        if (!line.startsWith("---")) deletions += 1;
      }
    }

    const addedLines = lines.filter((line) => line.startsWith("+") && !line.startsWith("+++"));
    const deletedLines = lines.filter((line) => line.startsWith("-") && !line.startsWith("---"));
    const normalizedAdded = addedLines.map((line) => line.slice(1));
    const normalizedDeleted = deletedLines.map((line) => line.slice(1));
    const lowerPatch = `${normalizedAdded.join("\n")}\n${normalizedDeleted.join("\n")}`.toLowerCase();

    const signals: ChangeSignal[] = [];
    const categories: string[] = [];
    const reasons: string[] = [];

    if (/if\s*\(|return\s+|throw\s+|catch\s*\(|await\s+|dispatch\(|setstate|validate|retry/i.test(lowerPatch)) {
      signals.push("state_transition");
      categories.push("behavior");
      reasons.push("Behavioral control flow or state changes were detected.");
    }

    if (/select\s+|insert\s+|update\s+|delete\s+|create\s+|migrat|schema|serialize|deserialize|json|sql/i.test(lowerPatch)) {
      signals.push("data_access");
      categories.push("data");
      reasons.push("Data access or schema behavior changed.");
    }

    if (/auth|authorize|token|secret|credential|permission|permissions|cors|csp|sanitize|session|jwt|allow\(|deny\(|role|admin/i.test(lowerPatch) || HIGH_SENSITIVITY_PATHS.some((path) => normalizedPath(filePath).includes(path))) {
      signals.push("auth_sensitive");
      categories.push("security");
      reasons.push("Security-sensitive logic was changed.");
    }

    if (/fetch\(|axios|http|graphql|route\(|router\.|res\.|req\.|rpc|openapi|api\//i.test(lowerPatch)) {
      signals.push("api_contract");
      categories.push("api");
      reasons.push("An API contract or boundary changed.");
    }

    if (/package\.json|lockfile|yarn|pnpm|npm|package-lock|dependencies|version/i.test(lowerPatch) || DEPENDENCY_PATHS.some((dependencyPath) => normalizedPath(filePath).includes(dependencyPath))) {
      signals.push("dependency_change");
      categories.push("dependency");
      reasons.push("A dependency or package definition was changed.");
    }

    if (/docker|deploy|ci\/|github\/workflows|helm|kubernetes|terraform|env\.|\.env/i.test(lowerPatch)) {
      signals.push("infrastructure_change");
      categories.push("infrastructure");
      reasons.push("Infrastructure or deployment configuration changed.");
    }

    if (/\btry\b|\bcatch\b|\bretry\b|\bthrow\b|\berror\b/i.test(lowerPatch)) {
      signals.push("error_handling");
      categories.push("error_handling");
      reasons.push("Error handling or fallback behavior changed.");
    }

    if (/comment|readme|docs?/i.test(lowerPatch)) {
      signals.push("documentation_only");
      categories.push("documentation");
      reasons.push("Documentation-only wording changed.");
    }

    if (normalizedAdded.length > 0 && normalizedAdded.every((line) => /^\s*(\/\/|\/\*|\*|#|<!--|-->|)$/.test(line))) {
      signals.push("documentation_only");
      categories.push("documentation");
      reasons.push("Comment-only hunk detected.");
    }

    if (normalizedAdded.length > 0 && normalizedDeleted.length > 0 && normalizedDeleted.length === normalizedAdded.length && normalizedDeleted.every((line, idx) => line.trim() === normalizedAdded[idx]?.trim())) {
      signals.push("formatting_only");
      categories.push("formatting");
      reasons.push("Formatting-only diff detected.");
    }

    if (normalizedAdded.length === 0 && normalizedDeleted.length === 0) {
      signals.push("incomplete_context");
      categories.push("incomplete");
    }

    const riskScore = scoreHunkSignals(signals, filePath, additions, deletions, hunkHeader);
    const reviewPriority = normalizeReviewPriority(riskScore, signals, categories, filePath);

    return {
      id: `${filePath}:${index}:${startLine ?? "unknown"}`,
      filePath,
      previousFilePath,
      hunkHeader,
      startLine,
      endLine,
      additions,
      deletions,
      patch: lines.join("\n"),
      changeType: "modified",
      signals: Array.from(new Set(signals)),
      categories: Array.from(new Set(categories)),
      reviewPriority,
      score: riskScore,
      reasons: Array.from(new Set(reasons)),
    };
  });
}

function scoreHunkSignals(signals: ChangeSignal[], filePath: string, additions: number, deletions: number, hunkHeader?: string): number {
  let score = 0;
  if (signals.includes("auth_sensitive")) score += 32;
  if (signals.includes("data_access")) score += 24;
  if (signals.includes("api_contract")) score += 18;
  if (signals.includes("dependency_change")) score += 12;
  if (signals.includes("infrastructure_change")) score += 20;
  if (signals.includes("error_handling")) score += 12;
  if (signals.includes("state_transition")) score += 14;
  if (signals.includes("documentation_only") || signals.includes("formatting_only")) score -= 20;
  if (signals.includes("incomplete_context")) score -= 5;

  const lowerPath = normalizedPath(filePath);
  if (HIGH_SENSITIVITY_PATHS.some((sensitive) => lowerPath.includes(sensitive))) score += 26;
  else if (MEDIUM_SENSITIVITY_PATHS.some((sensitive) => lowerPath.includes(sensitive))) score += 12;
  else if (LOW_SENSITIVITY_PATHS.some((sensitive) => lowerPath.includes(sensitive))) score -= 10;
  if (DEPENDENCY_PATHS.some((dependencyPath) => lowerPath.includes(dependencyPath))) score += 10;

  const magnitude = additions + deletions;
  if (magnitude > 20) score += 8;
  else if (magnitude <= 5 && (signals.some((signal) => ["auth_sensitive", "data_access", "api_contract", "infrastructure_change"].includes(signal)))) score += 12;

  if (hunkHeader && /\d+/.test(hunkHeader)) score += 2;
  return Math.max(0, Math.min(100, score));
}

function normalizeReviewPriority(score: number, signals: ChangeSignal[], categories: string[], filePath: string): ReviewPriority {
  const lowerPath = normalizedPath(filePath);
  const lowLevel = signals.includes("documentation_only") || signals.includes("formatting_only") || categories.includes("formatting");
  const criticalPath = HIGH_SENSITIVITY_PATHS.some((path) => lowerPath.includes(path));
  if (lowLevel && score < 25) return "ignore";
  if ((signals.includes("auth_sensitive") && !lowLevel) || (score >= 70 && criticalPath)) return "must_review";
  if (score >= 40 || signals.includes("api_contract") || signals.includes("data_access") || signals.includes("error_handling") || signals.includes("dependency_change")) return "review";
  if (score >= 20 || criticalPath) return "skim";
  return "ignore";
}

export function parsePatchIntoChangeUnits(file: SurfaceAnalysisFile): ChangeUnit[] {
  if (file.isBinary) {
    return [{
      id: `${file.path}:binary`,
      filePath: file.path,
      previousFilePath: file.previousFilename ?? undefined,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch ?? "",
      changeType: "binary",
      signals: ["binary_file"],
      categories: ["binary"],
      reviewPriority: file.path.includes("README") || file.path.toLowerCase().includes("docs") ? "ignore" : "skim",
      score: file.path.includes("README") || file.path.toLowerCase().includes("docs") ? 4 : 12,
      reasons: ["The file is binary and cannot be inspected with a unified diff."],
    }];
  }

  if (file.status === "removed" && file.path) {
    const patch = file.patch ?? "";
    const units = parseUnifiedDiffPatch(patch, file.path, file.previousFilename ?? undefined);
    return units.map((unit) => ({ ...unit, changeType: "deleted", reviewPriority: "must_review", score: Math.max(unit.score, 78), signals: Array.from(new Set([...unit.signals, "auth_sensitive"])), reasons: Array.from(new Set([...unit.reasons, "A sensitive file was deleted."])) }));
  }

  if (file.previousFilename && (file.status === "renamed" || (file.additions === 0 && file.deletions === 0))) {
    const isSensitive = HIGH_SENSITIVITY_PATHS.some((path) => normalizedPath(file.path).includes(path)) || HIGH_SENSITIVITY_PATHS.some((path) => normalizedPath(file.previousFilename ?? "").includes(path));
    return [{
      id: `${file.path}:rename`,
      filePath: file.path,
      previousFilePath: file.previousFilename,
      additions: file.additions,
      deletions: file.deletions,
      patch: file.patch ?? "",
      changeType: "renamed",
      signals: isSensitive ? ["auth_sensitive"] : ["incomplete_context"],
      categories: ["rename"],
      reviewPriority: isSensitive ? "must_review" : "review",
      score: isSensitive ? 72 : 36,
      reasons: ["A renamed file still carries path-based sensitivity, even when the patch is minimal."],
    }];
  }

  if (!file.patch || file.patch.trim() === "") {
    return [{
      id: `${file.path}:missing`,
      filePath: file.path,
      previousFilePath: file.previousFilename ?? undefined,
      additions: file.additions,
      deletions: file.deletions,
      patch: "",
      changeType: "modified",
      signals: ["incomplete_context"],
      categories: ["incomplete"],
      reviewPriority: "skim",
      score: 18,
      reasons: ["Patch data is truncated, missing, or unavailable. Review may be incomplete."],
    }];
  }

  return parseUnifiedDiffPatch(file.patch, file.path, file.previousFilename ?? undefined);
}

export function classifyChangeUnit(unit: ChangeUnit): ChangeUnit {
  if (unit.documentationType && unit.documentationType !== "docs_mixed_or_ambiguous") {
    return {
      ...unit,
      reviewPriority: unit.documentationDefaultDecision ?? "ignore",
      score: unit.documentationDefaultDecision === "review" ? 45 : unit.documentationDefaultDecision === "skim" ? 20 : 0,
    };
  }

  if (!unit.documentationType && (unit.signals.includes("documentation_only") || unit.signals.includes("formatting_only"))) {
    return { ...unit, reviewPriority: "ignore", score: Math.min(unit.score, 12) };
  }

  if (unit.filePath.includes("tests/")) {
    return { ...unit, signals: Array.from(new Set([...unit.signals, "test_change"])), reviewPriority: unit.reviewPriority === "must_review" ? "review" : unit.reviewPriority, score: Math.max(0, unit.score - 12) };
  }

  return unit;
}

export function scoreChangeUnit(unit: ChangeUnit): ChangeUnit {
  const next = classifyChangeUnit(unit);
  if (next.documentationType && next.documentationType !== "docs_mixed_or_ambiguous") {
    return next;
  }
  const sensitiveBoost = HIGH_SENSITIVITY_PATHS.some((path) => normalizedPath(next.filePath).includes(path)) ? 18 : MEDIUM_SENSITIVITY_PATHS.some((path) => normalizedPath(next.filePath).includes(path)) ? 8 : 0;
  const smallSensitiveBoost = next.additions + next.deletions <= 5 && (next.signals.includes("auth_sensitive") || next.signals.includes("data_access") || next.signals.includes("api_contract") || next.signals.includes("infrastructure_change")) ? 20 : 0;
  const score = Math.max(0, Math.min(100, next.score + sensitiveBoost + smallSensitiveBoost));
  return { ...next, score, reviewPriority: normalizeReviewPriority(score, next.signals, next.categories, next.filePath) };
}

export function buildChangeUnits(context: SurfacePullRequestAnalysisInput): ChangeUnit[] {
  const units = context.changedFiles
    .flatMap((file: SurfaceAnalysisFile) => parsePatchIntoChangeUnits({
      ...file,
      patchOmitted: file.patch === null,
      patchTruncated: Boolean(file.patch && file.patch.length > 0 && file.patch.length < file.patch.length),
    }));

  return units
    .map((unit) => {
      const classification = classifyDocumentationChange({
        path: unit.filePath,
        patch: unit.patch,
        additions: unit.additions,
        deletions: unit.deletions,
      }, context.changedFiles);

      if (!classification) return unit;

      return {
        ...unit,
        signals: Array.from(new Set([...unit.signals, "documentation_only"])),
        categories: Array.from(new Set([...unit.categories, "documentation", classification.type])),
        reasons: Array.from(new Set([...unit.reasons, ...classification.evidence])),
        documentationType: classification.type,
        documentationDefaultDecision: classification.defaultDecision,
        documentationSignals: classification.signals,
        documentationEvidence: classification.evidence,
        documentationRelatedFiles: classification.relatedImplementationFiles,
        documentationHasContradiction: classification.hasContradiction,
      } satisfies ChangeUnit;
    })
    .map((unit) => scoreChangeUnit(classifyChangeUnit(unit)));
}

export function buildChangeUnitCompression(units: ChangeUnit[]) {
  const mustReview = units.filter((unit) => unit.reviewPriority === "must_review");
  const review = units.filter((unit) => unit.reviewPriority === "review");
  const skim = units.filter((unit) => unit.reviewPriority === "skim");
  const ignore = units.filter((unit) => unit.reviewPriority === "ignore");
  const attentionCoverage = units.length === 0 ? 0 : Math.round(((mustReview.length + review.length) / units.length) * 100);
  const compressionRatio = units.length === 0 ? 0 : Math.round((1 - (mustReview.length + review.length + skim.length) / units.length) * 100);

  return {
    totalChangeUnits: units.length,
    mustReview,
    review,
    skim,
    ignore,
    attentionCoverage,
    compressionRatio,
  };
}

export function resolveCodeOwners(filePath: string, repositoryContext: RepositoryContext): string[] {
  const lower = normalizedPath(filePath);
  if (!repositoryContext.codeOwners || repositoryContext.codeOwners.length === 0) {
    return [
      ...HIGH_SENSITIVITY_PATHS.filter((path) => lower.includes(path)),
      ...MEDIUM_SENSITIVITY_PATHS.filter((path) => lower.includes(path)),
    ];
  }
  return repositoryContext.codeOwners.filter((rule) => lower.includes(rule.path.toLowerCase())).flatMap((rule) => rule.owners);
}
