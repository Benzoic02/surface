"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import AppShell from "@/components/layout/AppShell";
import { aggregateAnalyticsData, filterAnalyticsRecords, type DecisionLevel } from "@/lib/analytics/dashboard";
import type { SurfaceRepository } from "@/lib/github/types";

export type AnalyticsUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

type AnalyticsRecord = {
  repositoryFullName: string;
  number: number;
  title: string;
  updatedAt?: string | null;
  summary?: string | null;
  findings: Array<{ severity?: string; category?: string | null; filePath?: string | null; title?: string | null }>;
  decision: DecisionLevel;
  categories: string[];
};

type AnalyticsPageData = {
  records: AnalyticsRecord[];
  summary: {
    totalAnalyzed: number;
    priorityCount: number;
    attentionLoad: number;
    decisionCounts: Record<DecisionLevel, number>;
    repoBreakdown: Array<{ repositoryFullName: string; prs: number; attention: number; avgScore: number; mustReview: number }>;
    hotspots: Array<{ label: string; count: number; repository: string; delta: number }>;
    domainMix: Array<{ label: string; value: number; count: number }>;
  };
};

const decisionColors: Record<DecisionLevel, string> = {
  must_review: "bg-[#ff0066]",
  review: "bg-[#f5b942]",
  skim: "bg-[#42f5c8]",
  ignore: "bg-[#3d3d3d]",
};

function rangeLabel(dateString?: string | null) {
  if (!dateString) return "recently";
  const ms = Date.now() - new Date(dateString).getTime();
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 60) return `${minutes || 1}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function SummaryMetric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="border-b border-border px-4 py-5 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0">
      <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">{label}</p>
      <p className="mt-3 text-4xl font-medium tracking-[-0.05em] text-content-primary">{value}</p>
      <p className="mt-2 text-small text-content-muted">{hint}</p>
    </div>
  );
}

function TrendChart({ data }: { data: Array<{ label: string; value: number }> }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const gradientId = useId();
  const width = 640;
  const height = 220;
  const padding = 22;
  if (!data.length) {
    return <div className="flex h-56 items-center justify-center text-small text-content-muted">Not enough history to plot a trend.</div>;
  }
  const values = data.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values, 1);
  const points = data.map((point, index) => {
    const x = padding + (index / Math.max(data.length - 1, 1)) * (width - padding * 2);
    const y = height - padding - ((point.value - min) / Math.max(max - min, 1)) * (height - padding * 2);
    return { ...point, x, y };
  });
  const active = activeIndex === null ? points[points.length - 1] : points[activeIndex];
  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z`;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full">
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#42F5C8" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#42F5C8" stopOpacity="0.04" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
          <line
            key={ratio}
            x1={padding}
            x2={width - padding}
            y1={padding + (height - padding * 2) * ratio}
            y2={padding + (height - padding * 2) * ratio}
            stroke="rgba(255,255,255,0.08)"
            strokeDasharray="4 4"
          />
        ))}
        {activeIndex !== null && (
          <line x1={points[activeIndex].x} x2={points[activeIndex].x} y1={padding} y2={height - padding} stroke="rgba(255,255,255,0.14)" strokeDasharray="5 5" />
        )}
        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path d={linePath} fill="none" stroke="#42F5C8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {points.map((point, index) => (
          <g key={point.label} onMouseEnter={() => setActiveIndex(index)} onMouseLeave={() => setActiveIndex(null)}>
            <circle cx={point.x} cy={point.y} r={activeIndex === index ? 5 : 3.5} fill="#42F5C8" />
          </g>
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-[10px] uppercase tracking-[0.18em] text-content-muted">
        {data.map((point) => (
          <span key={point.label}>{point.label}</span>
        ))}
      </div>
      <div className="mt-4 border border-border bg-bg-primary px-4 py-3 text-small text-content-secondary">
        <span className="text-content-muted">{active.label}</span>
        <span className="ml-2 font-medium text-content-primary">{active.value}</span>
        <span className="ml-2">PRs analyzed</span>
      </div>
    </div>
  );
}

function BarRow({ label, value, total }: { label: string; value: number; total: number }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-small text-content-secondary">
        <span className="font-medium text-content-primary">{label}</span>
        <span>{value}%</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-bg-secondary">
        <div className="h-full rounded-full bg-[#42F5C8]" style={{ width: `${Math.min(100, (value / Math.max(total, 1)) * 100)}%` }} />
      </div>
    </div>
  );
}

export default function AnalyticsContent({
  user,
  data,
  repositories = [],
  selectedRepository = null,
}: {
  user: AnalyticsUser;
  data: AnalyticsPageData;
  repositories?: SurfaceRepository[];
  selectedRepository?: SurfaceRepository | null;
}) {
  const [range, setRange] = useState("30d");

  const rangeDays = Number.parseInt(range, 10);
  const visibleRecords = useMemo(
    () => filterAnalyticsRecords(data.records, rangeDays),
    [data.records, rangeDays],
  );

  const summary = useMemo(
    () => aggregateAnalyticsData(visibleRecords),
    [visibleRecords],
  );

  const trendRaw = useMemo(() => {
    const categories = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return categories.map((label, index) => {
      const recordsForDay = visibleRecords.filter((record) => {
        if (!record.updatedAt) return false;
        const time = new Date(record.updatedAt).getDay();
        return time === (index + 1) % 7;
      });
      return { label, value: recordsForDay.length };
    });
  }, [visibleRecords]);

  const decisionMix = [
    { key: "must_review", label: "Must review", value: summary.totalAnalyzed ? Math.round((summary.decisionCounts.must_review / summary.totalAnalyzed) * 100) : 0 },
    { key: "review", label: "Review", value: summary.totalAnalyzed ? Math.round((summary.decisionCounts.review / summary.totalAnalyzed) * 100) : 0 },
    { key: "skim", label: "Skim", value: summary.totalAnalyzed ? Math.round((summary.decisionCounts.skim / summary.totalAnalyzed) * 100) : 0 },
    { key: "ignore", label: "Ignore", value: summary.totalAnalyzed ? Math.round((summary.decisionCounts.ignore / summary.totalAnalyzed) * 100) : 0 },
  ];

  const repoRows = summary.repoBreakdown.slice(0, 6);
  const domainRows = summary.domainMix.slice(0, 6);
  const hotspots = summary.hotspots.slice(0, 5);
  const recent = [...visibleRecords].sort((left, right) => {
    const leftTime = left.updatedAt ? new Date(left.updatedAt).getTime() : 0;
    const rightTime = right.updatedAt ? new Date(right.updatedAt).getTime() : 0;
    return rightTime - leftTime;
  }).slice(0, 5);

  return (
    <AppShell user={user} repositories={repositories} selectedRepository={selectedRepository}>
      <div className="mx-auto max-w-[1500px] px-2 py-6 sm:px-4">
        <header className="flex flex-col gap-5 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-[clamp(2.1rem,3vw,3.5rem)] font-semibold tracking-[-0.06em] text-content-primary">Analytics</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-small text-content-muted">
            {[
              { value: "7d", label: "7d" },
              { value: "30d", label: "30d" },
              { value: "90d", label: "90d" },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => setRange(option.value)}
                className={`rounded-[4px] border px-2.5 py-1.5 transition ${range === option.value ? "border-[#42F5C8]/50 bg-bg-secondary text-content-primary" : "border-border bg-bg-primary text-content-muted hover:border-[#42F5C8]/30 hover:text-content-primary"}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </header>

        {summary.totalAnalyzed === 0 ? (
          <section className="mt-10 rounded-[4px] border border-border bg-bg-secondary p-10 text-center text-small text-content-secondary">
            <p className="text-h3 font-semibold text-content-primary">No analysis data yet</p>
            <p className="mt-2">Analyze a pull request to start building your review history.</p>
            <Link href="/reports" className="mt-6 inline-flex items-center rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-content-primary hover:border-[#42F5C8]/40">View reports</Link>
          </section>
        ) : (
          <>
            <section className="mt-8 overflow-hidden rounded-[4px] border border-border bg-bg-secondary">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Your account</p>
                <button type="button" className="rounded-[4px] border border-border bg-bg-primary px-2.5 py-1.5 text-small text-content-muted">
                  All time
                </button>
              </div>
              <div className="px-4 pb-1 pt-4">
                <h2 className="text-[clamp(2rem,3vw,3rem)] font-semibold tracking-[-0.06em] text-content-primary">Current review load</h2>
              </div>
              <div className="grid gap-0 md:grid-cols-3">
                <SummaryMetric label="PRs analyzed" value={String(summary.totalAnalyzed)} hint="Completed Surface analyses" />
                <SummaryMetric label="Priority PRs" value={String(summary.priorityCount)} hint="Must review + review" />
                <SummaryMetric label="Attention load" value={`${summary.attentionLoad}%`} hint={summary.priorityCount ? `${summary.priorityCount} PRs require review focus` : "No PRs need review"} />
              </div>
            </section>

            <section className="mt-8 grid gap-4 border border-border bg-bg-secondary md:grid-cols-4">
              <SummaryMetric label="Attention load" value={`${summary.attentionLoad}%`} hint={summary.priorityCount ? `${summary.priorityCount} PRs require review focus` : "No PRs need review"} />
              <SummaryMetric label="Priority PRs" value={String(summary.priorityCount)} hint="Must review + review" />
              <SummaryMetric label="Must review" value={String(summary.decisionCounts.must_review)} hint="Highest attention queue" />
              <SummaryMetric label="Review" value={String(summary.decisionCounts.review)} hint="Secondary review queue" />
            </section>

            <section className="mt-10 flex flex-col gap-8 xl:grid xl:grid-cols-[1.45fr_0.8fr]">
              <article className="border-b border-border pb-8 xl:border-b-0 xl:border-r xl:pr-8">
                <div className="mb-5 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Attention over time</p>
                    <h2 className="mt-1 text-card-title font-semibold text-content-primary">PR volume</h2>
                  </div>
                  <span className="text-small text-content-muted">Updated {rangeLabel(recent[0]?.updatedAt)}</span>
                </div>
                <TrendChart data={trendRaw} />
              </article>

              <aside className="pt-2 xl:pt-0">
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Review compression</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">Raw change surface vs. attention surface</h2>
                </div>
                <div className="space-y-5">
                  <div>
                    <div className="mb-2 flex items-end justify-between text-small text-content-secondary">
                      <span>Raw change surface</span>
                      <span>{summary.totalAnalyzed}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-[4px] bg-bg-secondary">
                      <div className="h-full w-full rounded-[4px] bg-[#3d3d3d]" />
                    </div>
                  </div>
                  <div>
                    <div className="mb-2 flex items-end justify-between text-small text-content-secondary">
                      <span>Surface attention surface</span>
                      <span>{summary.attentionLoad}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-[4px] bg-bg-secondary">
                      <div className="h-full rounded-[4px] bg-[#42F5C8]" style={{ width: `${Math.max(6, summary.attentionLoad)}%` }} />
                    </div>
                  </div>
                  <div className="pt-2 text-small text-content-secondary">
                    <span className="text-2xl font-medium tracking-[-0.04em] text-content-primary">{100 - summary.attentionLoad}%</span>
                    <span className="ml-2">compressed</span>
                  </div>
                  <p className="mt-1 text-small text-content-muted">Most analyzed work remains below the threshold for human review while a smaller share stays surfaced for judgment.</p>
                </div>
              </aside>
            </section>

            <section className="mt-10 grid gap-8 xl:grid-cols-[1.15fr_0.85fr]">
              <article className="border-b border-border pb-8 xl:border-b-0 xl:border-r xl:pr-8">
                <div className="mb-5 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Repositories</p>
                    <h2 className="mt-1 text-card-title font-semibold text-content-primary">Repository intelligence</h2>
                  </div>
                </div>
                <div className="overflow-hidden rounded-[4px] border border-border">
                  <table className="w-full border-collapse text-left text-small">
                    <thead className="bg-bg-primary text-[10px] uppercase tracking-[0.16em] text-content-muted">
                      <tr>
                        <th className="px-3 py-2.5 font-medium">Repository</th>
                        <th className="px-3 py-2.5 font-medium">PRs</th>
                        <th className="px-3 py-2.5 font-medium">Attention</th>
                        <th className="px-3 py-2.5 font-medium">Must review</th>
                        <th className="px-3 py-2.5 font-medium">Avg score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repoRows.map((repo: { repositoryFullName: string; prs: number; attention: number; mustReview: number; avgScore: number }) => (
                        <tr key={repo.repositoryFullName} className="border-t border-border hover:bg-bg-secondary/60">
                          <td className="px-3 py-3 font-medium text-content-primary"><Link href={`/repositories?repo=${encodeURIComponent(repo.repositoryFullName)}`}>{repo.repositoryFullName}</Link></td>
                          <td className="px-3 py-3 text-content-secondary">{repo.prs}</td>
                          <td className="px-3 py-3 text-content-secondary">{Math.min(99, repo.attention * 10)}%</td>
                          <td className="px-3 py-3 text-content-secondary">{repo.mustReview}</td>
                          <td className="px-3 py-3 text-content-secondary">{repo.avgScore.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>

              <aside>
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Where attention is concentrated</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">Risk domains</h2>
                </div>
                <div className="space-y-4">
                  {domainRows.map((domain: { label: string; value: number; count: number }) => (
                    <BarRow key={domain.label} label={domain.label} value={domain.value} total={100} />
                  ))}
                </div>
              </aside>
            </section>

            <section className="mt-10 grid gap-8 xl:grid-cols-[0.8fr_1.2fr]">
              <article className="border-b border-border pb-8 xl:border-b-0 xl:border-r xl:pr-8">
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Decision distribution</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">How Surface classifies analyzed work</h2>
                </div>
                <div className="mt-4 flex h-3 w-full overflow-hidden rounded-[4px] bg-bg-secondary">
                  {decisionMix.map((segment) => (
                    <div key={segment.key} className={`${decisionColors[segment.key as DecisionLevel]} h-full`} style={{ width: `${segment.value}%` }} title={`${segment.label}: ${segment.value}%`} />
                  ))}
                </div>
                <div className="mt-4 space-y-2 text-small text-content-secondary">
                  {decisionMix.map((segment) => (
                    <div key={segment.key} className="flex items-center justify-between">
                      <span className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${decisionColors[segment.key as DecisionLevel]}`} />{segment.label}</span>
                      <span>{segment.value}%</span>
                    </div>
                  ))}
                </div>
              </article>

              <article>
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Hotspots</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">Areas that repeatedly demand human attention</h2>
                </div>
                <div className="space-y-3">
                  {hotspots.length ? hotspots.map((hotspot: { repository: string; label: string; count: number; delta: number }) => (
                    <Link key={`${hotspot.repository}:${hotspot.label}`} href={`/reports`} className="block rounded-[4px] border border-border bg-bg-secondary px-3 py-3 transition hover:border-[#42F5C8]/35 hover:bg-bg-primary">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-content-primary">{hotspot.label}</p>
                          <p className="mt-1 text-small text-content-secondary">{hotspot.count} promoted changes</p>
                        </div>
                        <span className="text-small text-content-muted">{hotspot.delta > 0 ? `↑ ${hotspot.delta}%` : "→ stable"}</span>
                      </div>
                    </Link>
                  )) : (
                    <div className="rounded-[4px] border border-border bg-bg-secondary px-3 py-4 text-small text-content-muted">No hotspots yet.</div>
                  )}
                </div>
              </article>
            </section>

            <section className="mt-10 grid gap-8 xl:grid-cols-[0.95fr_1.05fr]">
              <article>
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Decision quality</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">Calibration data</h2>
                </div>
                <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-secondary">
                  <p>Calibration data will appear after reviewed decisions are available.</p>
                  <p className="mt-2 text-content-muted">Surface is not fabricating confidence percentages without benchmark data.</p>
                </div>
              </article>

              <article>
                <div className="mb-5">
                  <p className="text-[10px] uppercase tracking-[0.18em] text-content-muted">Recent intelligence</p>
                  <h2 className="mt-1 text-card-title font-semibold text-content-primary">Latest review signals</h2>
                </div>
                <div className="space-y-3">
                  {recent.map((item) => (
                    <Link key={`${item.repositoryFullName}-${item.number}`} href={`/reports/${encodeURIComponent(item.repositoryFullName.split("/")[0])}/${encodeURIComponent(item.repositoryFullName.split("/")[1])}/${item.number}`} className="block rounded-[4px] border border-border bg-bg-secondary px-3 py-3 transition hover:border-[#42F5C8]/35 hover:bg-bg-primary">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-[10px] uppercase tracking-[0.14em] text-content-muted">{item.repositoryFullName}</p>
                          <p className="mt-1 text-small text-content-primary">#{item.number} {item.title}</p>
                        </div>
                        <span className="text-small text-content-muted">{rangeLabel(item.updatedAt)}</span>
                      </div>
                      <p className="mt-2 text-small text-content-secondary">{item.summary ?? `${item.findings.length} findings surfaced`}</p>
                    </Link>
                  ))}
                </div>
              </article>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
