import "server-only";

import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import { buildReviewPrompt } from "../prompt";
import { AnalysisProviderError, type SurfaceAnalysisProvider } from "../provider";
import type {
  SurfaceAnalysisCategory,
  SurfaceAnalysisFinding,
  SurfaceAnalysisResult,
  SurfaceAnalysisSeverity,
} from "../types";

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const GEMINI_TIMEOUT_MS = 30_000;

const responseSchema = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    findings: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          severity: { type: "STRING", enum: ["low", "medium", "high", "critical"] },
          category: { type: "STRING", enum: ["security", "correctness", "regression", "performance", "data_integrity", "compatibility", "maintainability"] },
          title: { type: "STRING" },
          explanation: { type: "STRING" },
          filePath: { type: "STRING" },
          startLine: { type: "INTEGER", nullable: true },
          endLine: { type: "INTEGER", nullable: true },
          evidence: { type: "STRING" },
          suggestedFix: { type: "STRING", nullable: true },
          confidence: { type: "NUMBER" },
        },
        required: ["severity", "category", "title", "explanation", "filePath", "startLine", "endLine", "evidence", "suggestedFix", "confidence"],
      },
    },
  },
  required: ["summary", "findings"],
} as const;

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
};

function isSeverity(value: unknown): value is SurfaceAnalysisSeverity {
  return value === "low" || value === "medium" || value === "high" || value === "critical";
}

function isCategory(value: unknown): value is SurfaceAnalysisCategory {
  return value === "security" || value === "correctness" || value === "regression" || value === "performance" || value === "data_integrity" || value === "compatibility" || value === "maintainability";
}

function parseFinding(value: unknown): SurfaceAnalysisFinding | null {
  if (!value || typeof value !== "object") return null;
  const finding = value as Record<string, unknown>;
  if (!isSeverity(finding.severity) || !isCategory(finding.category)) return null;
  if (typeof finding.title !== "string" || typeof finding.explanation !== "string" || typeof finding.filePath !== "string" || typeof finding.evidence !== "string") return null;
  if (!(finding.startLine === null || Number.isInteger(finding.startLine)) || !(finding.endLine === null || Number.isInteger(finding.endLine))) return null;
  if (!(finding.suggestedFix === null || typeof finding.suggestedFix === "string") || typeof finding.confidence !== "number" || finding.confidence < 0 || finding.confidence > 1) return null;
  const startLine = finding.startLine as number | null;
  const endLine = finding.endLine as number | null;
  const suggestedFix = finding.suggestedFix as string | null;

  return {
    severity: finding.severity,
    category: finding.category,
    title: finding.title,
    explanation: finding.explanation,
    filePath: finding.filePath,
    startLine,
    endLine,
    evidence: finding.evidence,
    suggestedFix,
    confidence: finding.confidence,
  };
}

function parseResult(value: unknown, context: SurfacePullRequestAnalysisInput, provider: string, model: string): SurfaceAnalysisResult {
  if (!value || typeof value !== "object") throw new AnalysisProviderError("malformed_output", "The AI provider returned malformed output");
  const output = value as Record<string, unknown>;
  if (typeof output.summary !== "string" || !Array.isArray(output.findings)) throw new AnalysisProviderError("malformed_output", "The AI provider returned an invalid analysis shape");
  const findings = output.findings.map(parseFinding);
  if (findings.some((finding) => finding === null)) throw new AnalysisProviderError("malformed_output", "The AI provider returned an invalid finding");

  return {
    pullRequest: { id: context.pullRequest.id, number: context.pullRequest.number, repositoryFullName: context.pullRequest.repositoryFullName },
    repository: context.repository,
    provider,
    model,
    analyzedAt: new Date().toISOString(),
    status: "completed",
    context: context.completeness,
    summary: output.summary,
    findings: findings as SurfaceAnalysisFinding[],
  };
}

export function createGeminiProvider(
  environment: { GEMINI_API_KEY?: string; GEMINI_MODEL?: string } = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
  },
): SurfaceAnalysisProvider {
  const apiKey = environment.GEMINI_API_KEY;
  if (!apiKey) throw new AnalysisProviderError("missing_configuration", "GEMINI_API_KEY is not configured");
  const model = environment.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const providerName = "google-gemini";

  return {
    name: providerName,
    model,
    async analyze(context) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
      try {
        let response: Response;
        try {
          response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: buildReviewPrompt(context) }] }],
              generationConfig: { responseMimeType: "application/json", responseSchema },
            }),
            signal: controller.signal,
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") throw new AnalysisProviderError("provider_timeout", "The AI provider request timed out");
          throw new AnalysisProviderError("provider_unavailable", "The AI provider could not be reached");
        }

        if (response.status === 401 || response.status === 403) throw new AnalysisProviderError("provider_authentication", "The AI provider rejected the request");
        if (response.status === 429) throw new AnalysisProviderError("provider_rate_limit", "The AI provider rate limit was reached");
        if (!response.ok) throw new AnalysisProviderError("provider_unavailable", "The AI provider returned an unavailable response");

        const payload = (await response.json()) as GeminiResponse;
        const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
        if (!text) throw new AnalysisProviderError("empty_response", "The AI provider returned an empty response");
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          throw new AnalysisProviderError("malformed_output", "The AI provider returned invalid JSON");
        }
        return parseResult(parsed, context, providerName, model);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}