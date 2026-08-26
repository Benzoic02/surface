import type { SurfacePullRequestAnalysisInput } from "@/lib/pull-requests/context";
import type { SurfaceAnalysisResult } from "./types";

export type AnalysisProviderErrorCode =
  | "missing_configuration"
  | "provider_authentication"
  | "provider_rate_limit"
  | "provider_timeout"
  | "provider_unavailable"
  | "malformed_output"
  | "empty_response";

export class AnalysisProviderError extends Error {
  constructor(
    public readonly code: AnalysisProviderErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface SurfaceAnalysisProvider {
  readonly name: string;
  readonly model: string;
  analyze(context: SurfacePullRequestAnalysisInput): Promise<SurfaceAnalysisResult>;
}