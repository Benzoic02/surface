import "server-only";

import { randomUUID } from "node:crypto";

export function createAnalysisTraceId() {
  return `surface-analysis-${randomUUID()}`;
}

export function logAnalysisEvent(
  event: string,
  metadata: Record<string, string | number | null | undefined>,
) {
  console.info(event, Object.fromEntries(
    Object.entries(metadata).filter(([, value]) => value !== undefined && value !== null),
  ));
}
