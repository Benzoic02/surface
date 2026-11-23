import { describe, expect, it } from "vitest";
import { aggregateAnalyticsData, decisionFor, filterAnalyticsRecords } from "@/lib/analytics/dashboard";

describe("analytics aggregation", () => {
  it("maps review findings to a human decision tier", () => {
    expect(decisionFor([{ severity: "critical" } as never])).toBe("must_review");
    expect(decisionFor([{ severity: "medium" } as never])).toBe("review");
    expect(decisionFor([{ severity: "low" } as never])).toBe("skim");
    expect(decisionFor([])).toBe("ignore");
  });

  it("summarizes real analytics without inventing data", () => {
    const records = [
      {
        repositoryFullName: "acme/api",
        number: 10,
        title: "Auth fix",
        updatedAt: "2026-08-23T00:00:00.000Z",
        findings: [
          { severity: "critical", category: "security", filePath: "src/auth.ts" },
          { severity: "medium", category: "correctness", filePath: "src/service.ts" },
        ],
        summary: "Auth risk",
      },
      {
        repositoryFullName: "acme/web",
        number: 11,
        title: "UI polish",
        updatedAt: "2026-08-24T00:00:00.000Z",
        findings: [
          { severity: "low", category: "maintainability", filePath: "src/ui.tsx" },
        ],
        summary: "UI change",
      },
      {
        repositoryFullName: "acme/web",
        number: 12,
        title: "Cleanup",
        updatedAt: "2026-08-25T00:00:00.000Z",
        findings: [],
        summary: null,
      },
    ] as never[];

    const summary = aggregateAnalyticsData(records, {
      rangeDays: 30,
      asOf: Date.parse("2026-09-01T00:00:00.000Z"),
    });

    expect(summary.totalAnalyzed).toBe(3);
    expect(summary.priorityCount).toBe(1);
    expect(summary.attentionLoad).toBe(33);
    expect(summary.decisionCounts.must_review).toBe(1);
    expect(summary.decisionCounts.review).toBe(0);
    expect(summary.decisionCounts.skim).toBe(1);
    expect(summary.decisionCounts.ignore).toBe(1);
    expect(summary.repoBreakdown[0]?.repositoryFullName).toBe("acme/api");
    expect(summary.hotspots[0]?.label).toBe("src/auth.ts");
  });

  it("filters analytics by the selected time range and excludes unknown dates", () => {
    const asOf = Date.parse("2026-11-23T00:00:00.000Z");
    const records = [
      { repositoryFullName: "acme/api", number: 1, title: "Recent", updatedAt: "2026-11-20T00:00:00.000Z" },
      { repositoryFullName: "acme/api", number: 2, title: "Old", updatedAt: "2026-09-01T00:00:00.000Z" },
      { repositoryFullName: "acme/api", number: 3, title: "Unknown" },
    ];

    expect(filterAnalyticsRecords(records, 7, asOf).map((record) => record.title)).toEqual(["Recent"]);
    expect(filterAnalyticsRecords(records, 90, asOf).map((record) => record.title)).toEqual(["Recent", "Old"]);
    expect(aggregateAnalyticsData(records, { rangeDays: 7, asOf }).totalAnalyzed).toBe(1);
  });
});
