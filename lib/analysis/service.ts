import "server-only";

import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { createGeminiProvider } from "./providers/gemini";
import { AnalysisProviderError, type SurfaceAnalysisProvider } from "./provider";
import type { SurfaceAnalysisResult } from "./types";

export const MAX_ANALYSIS_INPUT_CHARACTERS = 1_000_000;

export type AnalysisServiceErrorCode = AnalysisProviderError["code"] | "invalid_context" | "oversized_input" | "provider_error";

export type AnalysisServiceError = {
  code: AnalysisServiceErrorCode;
  message: string;
};

export type AnalysisServiceResult =
  | { ok: true; analysis: SurfaceAnalysisResult }
  | { ok: false; error: AnalysisServiceError };

function validateContext(context: SurfacePullRequestAnalysisInput): AnalysisServiceError | null {
  if (!context || !context.repository?.fullName || !context.pullRequest?.id || !Array.isArray(context.changedFiles) || !context.completeness) {
    return { code: "invalid_context", message: "The pull request analysis context is invalid" };
  }
  return null;
}

function validateResult(result: SurfaceAnalysisResult, context: SurfacePullRequestAnalysisInput): AnalysisServiceError | null {
  if (
    !result ||
    typeof result !== "object" ||
    result.status !== "completed" ||
    !result.pullRequest ||
    !result.repository ||
    result.pullRequest.id !== context.pullRequest.id ||
    result.repository.fullName !== context.repository.fullName ||
    !Array.isArray(result.findings)
  ) {
    return { code: "malformed_output", message: "The AI provider returned an invalid analysis result" };
  }
  return null;
}

export async function analyzePullRequest(
  context: SurfacePullRequestAnalysisInput,
  provider?: SurfaceAnalysisProvider,
): Promise<AnalysisServiceResult> {
  const contextError = validateContext(context);
  if (contextError) return { ok: false, error: contextError };
  if (JSON.stringify(context).length > MAX_ANALYSIS_INPUT_CHARACTERS) {
    return { ok: false, error: { code: "oversized_input", message: "The pull request analysis context exceeds the configured limit" } };
  }

  try {
    const activeProvider = provider ?? createGeminiProvider();
    const analysis = await activeProvider.analyze(context);
    const resultError = validateResult(analysis, context);
    if (resultError) return { ok: false, error: resultError };
    return { ok: true, analysis };
  } catch (error) {
    if (error instanceof AnalysisProviderError) return { ok: false, error: { code: error.code, message: error.message } };
    return { ok: false, error: { code: "provider_error", message: "The AI provider failed to analyze the pull request" } };
  }
}