import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { buildValidationEvidence, type ValidationEvidence } from "@/lib/analysis/repository-aware";

export type EvidenceType =
  | "behavioral"
  | "sensitivity"
  | "repository"
  | "magnitude"
  | "test"
  | "validation"
  | "ownership"
  | "interaction"
  | "historical";

export type EvidenceDirection = "increases_attention" | "decreases_attention";
export type EvidenceDirectness = "direct" | "heuristic";

export type EvidenceItem = {
  id: string;
  type: EvidenceType;
  signal: string;
  source: string;
  direction: EvidenceDirection;
  strength: number;
  confidence: number;
  explanation: string;
  target: string;
  affectedFile?: string;
  affectedUnitId?: string;
  directness: EvidenceDirectness;
};

export type EvidenceModel = {
  evidence: EvidenceItem[];
  evidenceByUnit: Record<string, EvidenceItem[]>;
  riskFactors: string[];
  mitigatingFactors: string[];
  validationState: { status: "passed" | "failed" | "unknown"; details?: string };
  uncertainty: string[];
  confidence: number;
  aggregate: {
    total: number;
    direct: number;
    heuristic: number;
    increases: number;
    decreases: number;
  };
};

const normalizePath = (value: string): string => value.replace(/\\/g, "/").toLowerCase();

function addEvidence(
  map: Map<string, EvidenceItem>,
  item: EvidenceItem,
): void {
  const key = `${item.type}:${item.signal}:${item.target}`;
  const existing = map.get(key);
  if (!existing || item.strength > existing.strength || (item.strength === existing.strength && item.confidence > existing.confidence)) {
    map.set(key, item);
  }
}

function isSensitivePath(filePath: string): boolean {
  const value = normalizePath(filePath);
  return /(^|\/)(auth|authentication|authorization|session|permission|permissions|secret|security|token|payments?|billing|checkout|database|migrations?|supabase|middleware|policy|role|oauth|jwt)(\/|$|\.)/i.test(value)
    || /(^|\/)(auth|session|login|oauth|jwt|token|secret)([./]|$)/i.test(value);
}

function isTestPath(filePath: string): boolean {
  const value = normalizePath(filePath);
  return /(^|\/)(tests?|__tests__)(\/|$)|\.(test|spec)\./i.test(value);
}

function isDocumentationPath(filePath: string): boolean {
  const value = normalizePath(filePath);
  return /(^|\/)(readme|docs?)(\/|$)|\.md$|\.mdx$/i.test(value);
}

function isSharedPath(filePath: string): boolean {
  const value = normalizePath(filePath);
  return /(^|\/)(shared|core|index|lib|common)(\/|$)/.test(value);
}

function parseBehavioralSignals(patch: string | null): Array<{ signal: string; explanation: string; strength: number; confidence: number }> {
  if (!patch) return [];
  const lowered = patch.toLowerCase();
  const entries: Array<{ signal: string; explanation: string; strength: number; confidence: number }> = [];

  if (/\bif\s*\(|\bthrow\b|\bcatch\b|\breturn\b|\bawait\b|\bdispatch\b|\bsetstate\b|\bretry\b/i.test(lowered)) {
    entries.push({
      signal: "authorization_behavior",
      explanation: "The patch introduces or modifies control flow in a branch or auth gate.",
      strength: 24,
      confidence: 0.8,
    });
  }

  if (/fetch\(|axios|http|graphql|api\//i.test(lowered)) {
    entries.push({
      signal: "api_behavior",
      explanation: "The patch modifies API or request behavior in a visible contract surface.",
      strength: 18,
      confidence: 0.75,
    });
  }

  if (/\btry\b|\bcatch\b|\bretry\b|\berror\b/i.test(lowered)) {
    entries.push({
      signal: "error_handling",
      explanation: "Error handling semantics changed in the modified code path.",
      strength: 16,
      confidence: 0.78,
    });
  }

  return entries;
}

export function buildEvidenceModel(
  context: SurfacePullRequestAnalysisInput,
  validationEvidence: Partial<ValidationEvidence> = {},
): EvidenceModel {
  const evidenceMap = new Map<string, EvidenceItem>();
  const evidenceByUnit: Record<string, EvidenceItem[]> = {};
  const uncertainties = new Set<string>();
  const validation = buildValidationEvidence(validationEvidence);

  const add = (item: EvidenceItem, unitId?: string) => {
    addEvidence(evidenceMap, item);
    if (unitId) {
      evidenceByUnit[unitId] ??= [];
      evidenceByUnit[unitId].push(item);
    }
  };

  for (const file of context.changedFiles) {
    const target = file.path;
    const unitId = target;

    if (file.patch === null || file.patchOmitted || context.completeness.patchesTruncated) {
      add({
        id: `${target}:missing_patch`,
        type: "sensitivity",
        signal: "missing_patch",
        source: "patch",
        direction: "increases_attention",
        strength: 18,
        confidence: 0.45,
        explanation: "Patch data is unavailable or truncated, so direct behavioral evidence is incomplete.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
      uncertainties.add("patch_unavailable");
    }

    if (file.isBinary) {
      add({
        id: `${target}:binary_file`,
        type: "sensitivity",
        signal: "binary_file",
        source: "patch",
        direction: "increases_attention",
        strength: 14,
        confidence: 0.5,
        explanation: "The file is binary, so the deterministic engine cannot inspect the actual change content.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
      uncertainties.add("binary_file");
    }

    if (file.previousFilename && file.status === "renamed") {
      add({
        id: `${target}:renamed_file`,
        type: "sensitivity",
        signal: "renamed_file",
        source: "path",
        direction: "increases_attention",
        strength: 10,
        confidence: 0.6,
        explanation: "The change is a rename and may hide behavioral or ownership changes that are not directly visible in the patch.",
        target,
        affectedFile: target,
        directness: "heuristic",
      }, unitId);
    }

    if (isSensitivePath(file.path)) {
      add({
        id: `${target}:auth_sensitive_path`,
        type: "sensitivity",
        signal: "auth_sensitive_path",
        source: "path",
        direction: "increases_attention",
        strength: 24,
        confidence: 0.84,
        explanation: "The file path matches an auth, permission, or sensitive security surface.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    if (isDocumentationPath(file.path)) {
      add({
        id: `${target}:documentation_only`,
        type: "repository",
        signal: "documentation_only",
        source: "path",
        direction: "decreases_attention",
        strength: 18,
        confidence: 0.9,
        explanation: "The change is in a documentation path and is less likely to alter runtime behavior.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    if (!isSensitivePath(file.path) && !isTestPath(file.path) && !isDocumentationPath(file.path) && (file.additions ?? 0) + (file.deletions ?? 0) <= 12) {
      add({
        id: `${target}:isolated_change`,
        type: "repository",
        signal: "isolated_change",
        source: "repository",
        direction: "decreases_attention",
        strength: 12,
        confidence: 0.8,
        explanation: "The change is small, isolated, and outside sensitive repository surfaces, which reduces the urgency of review.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    if (isSharedPath(file.path) || /(^|\/)(shared|core|index)(\/|$)/.test(normalizePath(file.path))) {
      add({
        id: `${target}:shared_dependency`,
        type: "repository",
        signal: "shared_dependency",
        source: "repository",
        direction: "increases_attention",
        strength: 16,
        confidence: 0.72,
        explanation: "The file is in a shared subsystem that can widen the impact of a change.",
        target,
        affectedFile: target,
        directness: "heuristic",
      }, unitId);
    }

    const behavioralSignals = parseBehavioralSignals(file.patch);
    for (const signal of behavioralSignals) {
      add({
        id: `${target}:${signal.signal}`,
        type: "behavioral",
        signal: signal.signal,
        source: "patch",
        direction: "increases_attention",
        strength: signal.strength,
        confidence: signal.confidence,
        explanation: signal.explanation,
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    const additions = file.additions ?? 0;
    const deletions = file.deletions ?? 0;
    if (additions + deletions >= 100) {
      add({
        id: `${target}:large_change`,
        type: "magnitude",
        signal: "large_change",
        source: "size",
        direction: "increases_attention",
        strength: 14,
        confidence: 0.7,
        explanation: "The change is large enough to warrant a broader review of surface area and risk.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    const isTestFile = isTestPath(file.path);
    if (isTestFile) {
      add({
        id: `${target}:tests_updated`,
        type: "test",
        signal: "tests_updated",
        source: "patch",
        direction: "decreases_attention",
        strength: 16,
        confidence: 0.82,
        explanation: "The validation path for the behavior changed, which reduces the likelihood of an untested regression.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    if (!isTestFile && additions + deletions > 0 && !context.changedFiles.some((candidate) => isTestPath(candidate.path))) {
      add({
        id: `${target}:missing_tests`,
        type: "test",
        signal: "missing_tests",
        source: "test",
        direction: "increases_attention",
        strength: 18,
        confidence: 0.7,
        explanation: "A production behavior change has no corresponding test file in the same pull request.",
        target,
        affectedFile: target,
        directness: "direct",
      }, unitId);
    }

    if (!file.isBinary && file.patch !== null && file.patch.trim().length > 0 && context.completeness.complete === false) {
      add({
        id: `${target}:incomplete_context`,
        type: "sensitivity",
        signal: "incomplete_context",
        source: "context",
        direction: "increases_attention",
        strength: 10,
        confidence: 0.48,
        explanation: "The repository context is incomplete, so the exact blast radius cannot be fully determined.",
        target,
        affectedFile: target,
        directness: "heuristic",
      }, unitId);
    }
  }

  const riskyFiles = context.changedFiles.filter((file) => !isTestPath(file.path));
  if (riskyFiles.length > 1) {
    const first = riskyFiles[0];
    if (first) {
      add({
        id: `${first.path}:related_risky_changes`,
        type: "interaction",
        signal: "related_risky_changes",
        source: "interaction",
        direction: "increases_attention",
        strength: 18,
        confidence: 0.72,
        explanation: "Multiple risky files are changing within the same review surface, increasing the chance that the changes interact.",
        target: first.path,
        affectedFile: first.path,
        directness: "heuristic",
      }, first.path);
    }
  }

  const validationSignals = [
    { status: validation.build.status, signal: "ci_passed", failedSignal: "ci_failed", failText: "Build checks failed.", successText: "Build checks passed and reduce urgency." },
    { status: validation.test.status, signal: "ci_passed", failedSignal: "ci_failed", failText: "Tests failed.", successText: "Tests passed and reduce urgency." },
    { status: validation.lint.status, signal: "ci_passed", failedSignal: "ci_failed", failText: "Lint failed.", successText: "Lint passed and reduce urgency." },
  ];

  for (const validationItem of validationSignals) {
    if (validationItem.status === "failed") {
      add({
        id: `validation:ci_failed`,
        type: "validation",
        signal: "ci_failed",
        source: "validation",
        direction: "increases_attention",
        strength: 20,
        confidence: 0.8,
        explanation: validationItem.failText,
        target: "pull_request",
        directness: "direct",
      });
    } else if (validationItem.status === "passed") {
      add({
        id: `validation:ci_passed`,
        type: "validation",
        signal: "ci_passed",
        source: "validation",
        direction: "decreases_attention",
        strength: 12,
        confidence: 0.8,
        explanation: validationItem.successText,
        target: "pull_request",
        directness: "direct",
      });
    } else if (validationItem.status === "unknown") {
      add({
        id: `validation:validation_missing`,
        type: "validation",
        signal: "validation_missing",
        source: "validation",
        direction: "increases_attention",
        strength: 12,
        confidence: 0.35,
        explanation: "Validation status is unavailable for this change, so confidence in its safety is limited.",
        target: "pull_request",
        directness: "heuristic",
      });
      uncertainties.add("validation_unavailable");
    }
  }

  if (validation.build.status === "unknown" && validation.test.status === "unknown" && validation.lint.status === "unknown") {
    uncertainties.add("validation_unavailable");
  }

  if (context.repository.fullName.length === 0) {
    uncertainties.add("repository_context_missing");
  }

  if (!context.changedFiles.length) {
    uncertainties.add("empty_change_set");
  }

  const evidence = Array.from(evidenceMap.values()).sort((left, right) => right.strength - left.strength || right.confidence - left.confidence || left.signal.localeCompare(right.signal));
  const direct = evidence.filter((item) => item.directness === "direct").length;
  const heuristic = evidence.filter((item) => item.directness === "heuristic").length;
  const riskFactors = Array.from(new Set(evidence.filter((item) => item.direction === "increases_attention").map((item) => item.signal)));
  const mitigatingFactors = Array.from(new Set(evidence.filter((item) => item.direction === "decreases_attention").map((item) => item.signal)));

  const status = validation.build.status === "failed" || validation.test.status === "failed" || validation.lint.status === "failed"
    ? "failed"
    : validation.build.status === "passed" && validation.test.status === "passed" && validation.lint.status === "passed"
      ? "passed"
      : "unknown";

  const confidence = Math.max(0.1, Math.min(0.98,
    0.45 + direct * 0.08 + (mitigatingFactors.length > 0 ? 0.08 : 0) - uncertainties.size * 0.07,
  ));

  return {
    evidence,
    evidenceByUnit,
    riskFactors,
    mitigatingFactors,
    validationState: {
      status,
      details: status === "failed" ? "One or more validation checks failed." : status === "passed" ? "All available validation checks passed." : "Validation coverage is incomplete or unavailable.",
    },
    uncertainty: Array.from(uncertainties),
    confidence,
    aggregate: {
      total: evidence.length,
      direct,
      heuristic,
      increases: evidence.filter((item) => item.direction === "increases_attention").length,
      decreases: evidence.filter((item) => item.direction === "decreases_attention").length,
    },
  };
}
