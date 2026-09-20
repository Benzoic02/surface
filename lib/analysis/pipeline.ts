import { getPullRequest, getPullRequestFiles } from "@/lib/pull-requests/service";
import { buildPullRequestAnalysisContext } from "@/lib/pull-requests/context";
import { saveAnalysisResult } from "@/lib/analysis/repository";
import { createAnalysisJob } from "@/lib/analysis/jobs";
import { buildSurfaceAttentionResult, type SurfaceAttentionAssessment } from "@/lib/analysis/attention-engine";
import { buildReviewDecision } from "@/lib/analysis/review-decision";
import { reasonAboutAttention, GeminiReasoningProvider } from "@/lib/analysis/reasoning";
import type { SurfaceAnalysisFinding } from "@/lib/analysis/types";
import { createAnalysisTraceId, logAnalysisEvent } from "@/lib/analysis/trace";

function createReasoningProvider(): SurfaceReasoningProvider {
  if (typeof GeminiReasoningProvider === "function") {
    return new GeminiReasoningProvider();
  }

  return {
    name: "deterministic-fallback",
    async reason(): Promise<AttentionReasoning> {
      return {
        executiveSummary: "The deterministic attention engine selected the relevant change surface.",
        attentionNarrative: "Only deterministic attention evidence was available for this PR review.",
        keyRisks: [],
        importantRelationships: [],
        recommendedReviewOrder: [],
        confidence: "insufficient_evidence",
        uncertainty: ["The reasoning provider was unavailable, so only deterministic evidence was used."],
        findings: [],
      };
    },
  };
}
import { GitHubApiError, type AuthenticatedGitHubIntegration } from "@/lib/github/service";
import type { AttentionReasoning, SurfaceReasoningProvider } from "@/lib/analysis/reasoning";

export type AnalyzePullRequestIntelligenceOptions = {
  userId: string;
  repositoryOwner: string;
  repositoryName: string;
  pullRequestNumber: number;
  triggerType?: "manual" | "pr_opened" | "pr_synchronized" | "pr_reopened" | "benchmark" | "reanalysis";
  headSha?: string | null;
  baseSha?: string | null;
  useAdminDatabase?: boolean;
  traceId?: string;
};

export type CanonicalAssessmentResult = SurfaceAttentionAssessment & {
  provider: string;
  model: string;
  analyzedAt: string;
  status: "completed";
  summary: string;
  findings: SurfaceAnalysisFinding[];
  reasoning: ReturnType<typeof reasonAboutAttention> extends Promise<infer T> ? T : never;
};

export type AnalyzePullRequestIntelligenceSuccess = {
  ok: true;
  job: ReturnType<typeof createAnalysisJob>;
  analysis: CanonicalAssessmentResult;
  persisted: Awaited<ReturnType<typeof saveAnalysisResult>>;
};

export type AnalyzePullRequestIntelligenceFailure = {
  ok: false;
  error: string;
  status: number;
  message?: string;
  context?: unknown;
};

export type AnalyzePullRequestIntelligenceResult = AnalyzePullRequestIntelligenceSuccess | AnalyzePullRequestIntelligenceFailure;

function canonicalAssessmentToLegacyFindings(assessment: SurfaceAttentionAssessment, reviewDecision: ReturnType<typeof buildReviewDecision>): SurfaceAnalysisFinding[] {
  const decisions = reviewDecision.rankedDecisions.length > 0
    ? reviewDecision.rankedDecisions
    : (assessment.promotedChangeUnits ?? assessment.changeUnits ?? []).map((unit) => ({
        decision: unit.reviewPriority === "must_review" ? "must_review" : unit.reviewPriority === "review" ? "review" : unit.reviewPriority === "skim" ? "skim" : "ignore",
        score: unit.score,
        confidence: unit.confidence ?? 0.8,
        changeUnitId: unit.id,
        filePath: unit.filePath,
        lineStart: unit.startLine ?? 1,
        lineEnd: unit.endLine ?? unit.startLine ?? 1,
        title: unit.filePath,
        conciseReason: unit.reasons.join("; ") || "Surface identified this file as part of the promoted attention surface.",
        humanQuestion: "Does this change preserve the expected behavior for the affected path?",
        riskFactors: unit.categories ?? [],
        mitigatingFactors: [],
        uncertainty: [],
        evidenceIds: [],
        validationState: "passed",
      }));

  return decisions
    .filter((decision) => decision.decision !== "ignore")
    .map((decision) => {
      const authSensitive = /auth|session|permission|authorization|security|token|jwt|oauth|admin|role|rbac|acl|middleware|policy/i.test(decision.filePath)
        || decision.riskFactors.some((factor) => /auth|session|permission|authorization|security|token|jwt|oauth|admin|role|rbac|acl|middleware|policy/i.test(factor));
      const dependencySensitive = /dependency|shared|api|route|service|schema|serializer|core|lib|common/i.test(decision.filePath)
        || decision.riskFactors.some((factor) => /dependency|shared|api|route|service|schema|serializer|core|lib|common/i.test(factor));
      const databaseSensitive = /database|migration|schema|sql|supabase|tenant/i.test(decision.filePath)
        || decision.riskFactors.some((factor) => /database|migration|schema|sql|supabase|tenant/i.test(factor));
      const category = authSensitive
        ? "security"
        : dependencySensitive
          ? "compatibility"
          : databaseSensitive
            ? "data_integrity"
            : /performance|cache|index|optimi/i.test(decision.filePath)
              ? "performance"
              : "correctness";

      return {
        severity: decision.decision === "must_review" ? "critical" : decision.decision === "review" ? "high" : "medium",
        category,
        title: decision.title,
        explanation: decision.conciseReason,
        filePath: decision.filePath,
        startLine: decision.lineStart,
        endLine: decision.lineEnd,
        evidence: decision.conciseReason,
        suggestedFix: null,
        confidence: Number(decision.confidence.toFixed(2)),
      } satisfies SurfaceAnalysisFinding;
    });
}

function buildCanonicalAnalysis(
  assessment: SurfaceAttentionAssessment,
  reviewDecision: ReturnType<typeof buildReviewDecision>,
  reasoning: Awaited<ReturnType<typeof reasonAboutAttention>>,
): CanonicalAssessmentResult {
  const summary = reasoning.executiveSummary || reviewDecision.prDecision.compressedSummary || "Surface completed the deterministic attention assessment.";
  const findings = canonicalAssessmentToLegacyFindings(assessment, reviewDecision);

  return {
    ...assessment,
    provider: "surface-deterministic",
    model: "surface-attention-v1",
    analyzedAt: new Date().toISOString(),
    status: "completed",
    summary,
    findings,
    reasoning,
    overallScore: assessment.overallAttentionScore,
    priority: assessment.overallPriority,
    reviewDecision: reviewDecision.prDecision.overallDecision,
    confidence: assessment.confidence,
    evidence: assessment.evidence,
    validationEvidence: assessment.validationEvidence,
    uncertainty: Array.from(new Set([...assessment.uncertainty, ...reviewDecision.prDecision.uncertainty])).slice(0, 20),
  } as CanonicalAssessmentResult;
}

export async function analyzePullRequestIntelligence(
  integration: AuthenticatedGitHubIntegration,
  options: AnalyzePullRequestIntelligenceOptions,
): Promise<AnalyzePullRequestIntelligenceResult> {
  const { userId, repositoryOwner, repositoryName, pullRequestNumber, triggerType = "manual", headSha, baseSha, useAdminDatabase } = options;
  const traceId = options.traceId ?? createAnalysisTraceId();
  const startedAt = Date.now();
  const safeContext = { traceId, owner: repositoryOwner, repository: repositoryName, pullNumber: pullRequestNumber, headSha: headSha ?? null, analysisVersion: "v1" };

  try {
    logAnalysisEvent("analysis.start", safeContext);
    logAnalysisEvent("github.context.start", safeContext);
    const pullRequest = await getPullRequest(integration, repositoryOwner, repositoryName, pullRequestNumber);
    const files = await getPullRequestFiles(integration, repositoryOwner, repositoryName, pullRequestNumber);
    const context = buildPullRequestAnalysisContext(pullRequest, files);
    logAnalysisEvent("github.context.success", { ...safeContext, headSha: pullRequest.headSha, duration: Date.now() - startedAt, changedFiles: files.files.length });

    if (!context.completeness.complete) {
      logAnalysisEvent("analysis.failed", { ...safeContext, stage: "context", category: "ANALYSIS_CONTEXT_INVALID", duration: Date.now() - startedAt });
      return { ok: false, error: "incomplete_context", status: 422, context: context.completeness };
    }

    logAnalysisEvent("analysis.pipeline.start", { ...safeContext, headSha: pullRequest.headSha });
    const assessment = buildSurfaceAttentionResult(context);
    logAnalysisEvent("analysis.pipeline.deterministic.success", { ...safeContext, headSha: pullRequest.headSha, duration: Date.now() - startedAt });
    const reviewDecision = buildReviewDecision(assessment);
    const reasoning = await reasonAboutAttention(assessment, createReasoningProvider());
    logAnalysisEvent("analysis.pipeline.ai.success", { ...safeContext, headSha: pullRequest.headSha, duration: Date.now() - startedAt });
    const analysis = buildCanonicalAnalysis(assessment, reviewDecision, reasoning);

    const job = createAnalysisJob({
      user_id: userId,
      repository_id: `${repositoryOwner}/${repositoryName}`,
      pull_request_id: pullRequest.id,
      trigger_type: triggerType,
      status: "completed",
      head_sha: headSha ?? null,
      base_sha: baseSha ?? null,
      analysis_version: "v1",
    });

    const changedFiles = Array.isArray(context.changedFiles) ? context.changedFiles : [];
    const persisted = await saveAnalysisResult({
      userId,
      pullRequest,
      result: analysis,
      files: changedFiles.map((file) => ({
        path: file.path,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        changes: file.changes,
        patch: file.patch,
        previousFilename: file.previousFilename,
        isBinary: file.isBinary,
        patchAvailable: !("patchOmitted" in file && Boolean(file.patchOmitted)),
        patchTruncated: "patchTruncated" in file && Boolean(file.patchTruncated),
      })),
      useAdminDatabase,
    });
    logAnalysisEvent("analysis.persistence." + (persisted.ok ? "success" : "failure"), { ...safeContext, headSha: pullRequest.headSha, duration: Date.now() - startedAt, category: persisted.ok ? undefined : "PERSISTENCE_FAILED" });

    if (!persisted.ok) {
      return { ok: false, error: "analysis_persistence_failed", status: 502, message: persisted.error };
    }

    logAnalysisEvent("analysis.complete", { ...safeContext, headSha: pullRequest.headSha, duration: Date.now() - startedAt });
    return {
      ok: true,
      job,
      analysis,
      persisted,
    };
  } catch (error) {
    if (error instanceof GitHubApiError) {
      const status = error.status === 401 || error.status === 403 || error.status === 404 ? error.status : 502;
      logAnalysisEvent("github.context.failure", { ...safeContext, status, category: status === 403 ? "GITHUB_PERMISSION_DENIED" : status === 401 ? "GITHUB_AUTHENTICATION_FAILED" : status === 404 ? "GITHUB_PR_NOT_FOUND" : "GITHUB_CONTEXT_FAILED", duration: Date.now() - startedAt });
      return {
        ok: false,
        error: status === 404 ? "pull_request_not_found" : "github_request_failed",
        status,
      };
    }

    logAnalysisEvent("analysis.failed", { ...safeContext, stage: "pipeline", category: "ANALYSIS_PIPELINE_FAILED", duration: Date.now() - startedAt });
    return { ok: false, error: "analysis_context_unavailable", status: 502 };
  }
}
