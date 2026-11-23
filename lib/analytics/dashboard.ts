export type DecisionLevel = "must_review" | "review" | "skim" | "ignore";

export type AnalyticsFindingLike = {
  severity?: "low" | "medium" | "high" | "critical" | string;
  category?: string | null;
  filePath?: string | null;
  title?: string | null;
};

export type AnalyticsRecordLike = {
  repositoryFullName: string;
  number: number;
  title: string;
  updatedAt?: string | null;
  findings?: AnalyticsFindingLike[];
  summary?: string | null;
};

export function filterAnalyticsRecords<T extends AnalyticsRecordLike>(
  records: readonly T[],
  rangeDays?: number,
  asOf = Date.now(),
): T[] {
  const validRecords = (records ?? []).filter((record) => record && typeof record.repositoryFullName === "string");

  if (!Number.isFinite(rangeDays) || !rangeDays || rangeDays <= 0) {
    return validRecords;
  }

  const rangeStart = asOf - rangeDays * 24 * 60 * 60 * 1000;
  return validRecords.filter((record) => {
    const updatedAt = record.updatedAt ? Date.parse(record.updatedAt) : Number.NaN;
    return Number.isFinite(updatedAt) && updatedAt >= rangeStart && updatedAt <= asOf;
  });
}

export type AnalyticsSummary = {
  totalAnalyzed: number;
  priorityCount: number;
  attentionLoad: number;
  decisionCounts: Record<DecisionLevel, number>;
  repoBreakdown: Array<{
    repositoryFullName: string;
    prs: number;
    attention: number;
    avgScore: number;
    mustReview: number;
  }>;
  hotspots: Array<{
    label: string;
    count: number;
    repository: string;
    delta: number;
  }>;
  domainMix: Array<{ label: string; value: number; count: number }>;
};

export function decisionFor(findings: AnalyticsFindingLike[]): DecisionLevel {
  if (findings.some(({ severity }) => severity === "critical" || severity === "high")) return "must_review";
  if (findings.some(({ severity }) => severity === "medium")) return "review";
  if (findings.some(({ severity }) => severity === "low")) return "skim";
  return "ignore";
}

export function aggregateAnalyticsData(
  records: AnalyticsRecordLike[],
  options: { rangeDays?: number; asOf?: number } = {},
): AnalyticsSummary {
  const decisionCounts: Record<DecisionLevel, number> = { must_review: 0, review: 0, skim: 0, ignore: 0 };
  const repoMap = new Map<string, { prs: number; attention: number; mustReview: number; scores: number[]; }>();
  const hotspotMap = new Map<string, { label: string; count: number; repository: string; delta: number }>();
  const domainMap = new Map<string, number>();

  const validRecords = filterAnalyticsRecords(records, options.rangeDays, options.asOf);
  const totalAnalyzed = validRecords.length;

  for (const record of validRecords) {
    const findings = Array.isArray(record.findings) ? record.findings : [];
    const decision = decisionFor(findings);
    decisionCounts[decision] += 1;

    const repoEntry = repoMap.get(record.repositoryFullName) ?? { prs: 0, attention: 0, mustReview: 0, scores: [] };
    repoEntry.prs += 1;
    repoEntry.attention += decision === "must_review" || decision === "review" ? 1 : 0;
    repoEntry.mustReview += decision === "must_review" ? 1 : 0;
    repoEntry.scores.push(Math.max(1, Math.min(10, findings.length * 2 + (decision === "must_review" ? 4 : decision === "review" ? 2 : 0))));
    repoMap.set(record.repositoryFullName, repoEntry);

    for (const finding of findings) {
      const category = typeof finding.category === "string" && finding.category.trim() ? finding.category : "unclassified";
      domainMap.set(category, (domainMap.get(category) ?? 0) + 1);

      const fileLabel = typeof finding.filePath === "string" && finding.filePath.trim() ? finding.filePath.trim() : finding.title ?? "unknown";
      const hotspotKey = `${record.repositoryFullName}:${fileLabel}`;
      const hotspot = hotspotMap.get(hotspotKey) ?? { label: fileLabel, count: 0, repository: record.repositoryFullName, delta: 0 };
      hotspot.count += 1;
      hotspot.delta = hotspot.delta || 0;
      hotspotMap.set(hotspotKey, hotspot);
    }
  }

  const priorityCount = decisionCounts.must_review + decisionCounts.review;
  const attentionLoad = totalAnalyzed > 0 ? Math.round((priorityCount / totalAnalyzed) * 100) : 0;

  const repoBreakdown = Array.from(repoMap.entries())
    .map(([repositoryFullName, value]) => ({
      repositoryFullName,
      prs: value.prs,
      attention: value.attention,
      avgScore: value.scores.length ? Number((value.scores.reduce((sum, score) => sum + score, 0) / value.scores.length).toFixed(1)) : 0,
      mustReview: value.mustReview,
    }))
    .sort((left, right) => right.attention - left.attention || right.prs - left.prs);

  const hotspots = Array.from(hotspotMap.values())
    .sort((left, right) => right.count - left.count)
    .slice(0, 6)
    .map((item) => ({ ...item, count: item.count }));

  const domainMix = Array.from(domainMap.entries())
    .map(([label, count]) => ({ label, value: totalAnalyzed > 0 ? Math.round((count / totalAnalyzed) * 100) : 0, count }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 8);

  return {
    totalAnalyzed,
    priorityCount,
    attentionLoad,
    decisionCounts,
    repoBreakdown,
    hotspots,
    domainMix,
  };
}
