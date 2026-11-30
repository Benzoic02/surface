export function isAnalysisWorkerAuthorized(request: Request) {
  const expected = process.env.ANALYSIS_WORKER_SECRET ?? process.env.CRON_SECRET;
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return Boolean(expected && provided && provided === expected);
}
