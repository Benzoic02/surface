"use client";

import { useId, useState } from "react";
import AppShell from "@/components/layout/AppShell";

const weeklyTrend = [
  { label: "Mon", value: 4.2 },
  { label: "Tue", value: 5.1 },
  { label: "Wed", value: 4.7 },
  { label: "Thu", value: 6.2 },
  { label: "Fri", value: 5.8 },
  { label: "Sat", value: 3.9 },
  { label: "Sun", value: 4.4 },
];

const monthlyTrend = [
  { label: "Jan", value: 5.6 },
  { label: "Feb", value: 6.2 },
  { label: "Mar", value: 6.8 },
  { label: "Apr", value: 7.1 },
  { label: "May", value: 7.5 },
  { label: "Jun", value: 8.2 },
];

const repoComparisons = [
  {
    name: "api-server",
    segments: [
      { label: "Auth", value: 46, color: "bg-danger" },
      { label: "DB", value: 28, color: "bg-teal" },
      { label: "UI", value: 26, color: "bg-sky-400" },
    ],
  },
  {
    name: "web-frontend",
    segments: [
      { label: "Auth", value: 18, color: "bg-danger" },
      { label: "DB", value: 12, color: "bg-teal" },
      { label: "UI", value: 70, color: "bg-sky-400" },
    ],
  },
  {
    name: "mobile-app",
    segments: [
      { label: "Auth", value: 31, color: "bg-danger" },
      { label: "DB", value: 16, color: "bg-teal" },
      { label: "UI", value: 53, color: "bg-sky-400" },
    ],
  },
];

const riskDistribution = [
  [1, 0, 1, 0, 1],
  [0, 1, 1, 1, 0],
  [1, 1, 1, 0, 1],
  [0, 0, 1, 1, 1],
];

const categories = [
  { name: "Authentication", value: 82, detail: "Highest review concentration" },
  { name: "Payments", value: 64, detail: "Strong operational sensitivity" },
  { name: "Data models", value: 57, detail: "Schema changes remain watchful" },
  { name: "UI flows", value: 41, detail: "Lower urgency, broader surface" },
];

const productivityCards = [
  { title: "Faster triage", value: "2.1x", detail: "PRs now reach a review-ready state faster." },
  { title: "Lower noise", value: "63%", detail: "Less time spent reading low-signal changes." },
  { title: "Better focus", value: "4.7 hrs", detail: "Saved each week by cutting manual review churn." },
];

const streaks = [
  { label: "Review streak", value: "18 days" },
  { label: "Weekly cadence", value: "6/7 days" },
  { label: "High-signal reviews", value: "92%" },
];

const historicalInsights = [
  "The average review cycle shortened by 27% over the last quarter.",
  "Surface now flags the same issues earlier, before they become release blockers.",
  "High-risk PRs are being identified with increasing consistency across all major repositories.",
];

function LineChart({ data, color = "#42F5C8" }: { data: Array<{ label: string; value: number }>; color?: string }) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const gradientId = useId();
  const width = 480;
  const height = 220;
  const padding = 24;
  const max = Math.max(...data.map((item) => item.value));
  const min = Math.min(...data.map((item) => item.value));
  const range = max - min || 1;

  const points = data.map((item, index) => {
    const x = padding + (index / Math.max(data.length - 1, 1)) * (width - padding * 2);
    const y = height - padding - ((item.value - min) / range) * (height - padding * 2);
    return { ...item, x, y };
  });

  const linePath = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z`;
  const activePoint = hoveredIndex === null ? points[points.length - 1] : points[hoveredIndex];
  const insight = hoveredIndex === null
    ? "Hover a point to see how this trend changed and what it means for review focus."
    : `${activePoint.label} reached ${activePoint.value.toFixed(1)} on Surface’s signal scale. ${activePoint.value >= (max + min) / 2 ? "That is a strong peak and deserves extra attention." : "The line remains steady, suggesting consistent review quality without a sharp spike."}`;

  return (
    <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full">
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0.03" />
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
          {hoveredIndex !== null && (
            <line
              x1={points[hoveredIndex].x}
              x2={points[hoveredIndex].x}
              y1={padding}
              y2={height - padding}
              stroke="rgba(255,255,255,0.14)"
              strokeDasharray="5 5"
            />
          )}
          <path d={areaPath} fill={`url(#${gradientId})`} />
          <path d={linePath} fill="none" stroke={color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          {points.map((point, index) => {
            const isActive = hoveredIndex === index;
            return (
              <g key={point.label} onMouseEnter={() => setHoveredIndex(index)} onMouseLeave={() => setHoveredIndex(null)}>
                <circle cx={point.x} cy={point.y} r={isActive ? 6.5 : 4.5} fill={color} />
                <circle cx={point.x} cy={point.y} r={isActive ? 10 : 8} fill="transparent" stroke={color} strokeOpacity={isActive ? 0.35 : 0.2} />
                {isActive && (
                  <text x={point.x} y={point.y - 12} textAnchor="middle" fill={color} fontSize="11" fontWeight="600">
                    {point.value.toFixed(1)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-2 flex justify-between text-[11px] uppercase tracking-[0.16em] text-content-muted">
        {data.map((item) => (
          <span key={item.label}>{item.label}</span>
        ))}
      </div>
      <div className="mt-4 rounded-[4px] border border-border bg-bg-primary px-4 py-3">
        <p className="text-caption uppercase tracking-[0.16em] text-content-muted">Hover insight</p>
        <p className="mt-2 text-small text-content-secondary">{insight}</p>
      </div>
    </div>
  );
}

function MetricCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-[4px] border border-border bg-bg-secondary p-5">
      <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{label}</p>
      <p className="mt-3 text-h3 font-semibold text-content-primary">{value}</p>
      <p className="mt-2 text-small text-content-secondary">{detail}</p>
    </div>
  );
}

export type AnalyticsUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

export default function AnalyticsContent({ user }: { user: AnalyticsUser }) {
  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-2 py-2 sm:px-4 lg:px-0">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Analytics</p>
              <h1 className="mt-3 text-h2 font-semibold text-content-primary">
                Surface compounds review leverage over time.
              </h1>
              <p className="mt-4 text-body text-content-secondary">
                This page focuses on the long-term value the team receives from better signal, better sequencing, and fewer hours spent reading noise.
              </p>
            </div>
            <div className="rounded-[4px] border border-border bg-bg-secondary px-4 py-3 text-small text-content-secondary">
              <p className="font-semibold text-content-primary">Last 90 days</p>
              <p className="mt-1">Review quality is trending upward while review effort is shrinking.</p>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <MetricCard label="Time saved" value="24.6 hrs" detail="Across the last month of review work." />
          <MetricCard label="Review compression" value="68%" detail="Less code to inspect per PR than raw diff volume." />
          <MetricCard label="Average Surface Score" value="8.4 / 10" detail="Signal quality remains consistently strong." />
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Weekly trends</p>
                <h2 className="mt-2 text-card-title font-semibold text-content-primary">Signal is rising midweek</h2>
              </div>
              <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1 text-small text-content-muted">+12% vs last week</span>
            </div>
            <div className="mt-6">
              <LineChart data={weeklyTrend} />
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Monthly trends</p>
                <h2 className="mt-2 text-card-title font-semibold text-content-primary">Momentum is compounding</h2>
              </div>
            </div>
            <div className="mt-6">
              <LineChart data={monthlyTrend} color="#D0FFF6" />
            </div>
          </article>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Repository comparisons</p>
                <h2 className="mt-2 text-card-title font-semibold text-content-primary">Risk mix differs by system</h2>
              </div>
            </div>
            <div className="mt-6 space-y-5">
              {repoComparisons.map((repo) => (
                <div key={repo.name}>
                  <div className="flex items-center justify-between text-small text-content-secondary">
                    <span className="font-semibold text-content-primary">{repo.name}</span>
                    <span>{repo.segments.reduce((sum, item) => sum + item.value, 0)} pts</span>
                  </div>
                  <div className="mt-3 flex h-2 overflow-hidden rounded-[4px] bg-bg-secondary">
                    {repo.segments.map((segment) => (
                      <div key={`${repo.name}-${segment.label}`} className={`h-2 ${segment.color}`} style={{ width: `${segment.value}%` }} />
                    ))}
                  </div>
                  <div className="mt-2 flex gap-3 text-[11px] uppercase tracking-[0.16em] text-content-muted">
                    {repo.segments.map((segment) => (
                      <span key={`${repo.name}-${segment.label}-label`}>{segment.label}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Risk distribution</p>
                <h2 className="mt-2 text-card-title font-semibold text-content-primary">Hotspots cluster around auth and data</h2>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-5 gap-2">
              {riskDistribution.flat().map((cell, index) => (
                <div
                  key={`${index}-${cell}`}
                  className={`aspect-square rounded-[4px] ${cell ? "bg-teal" : "bg-bg-secondary"}`}
                />
              ))}
            </div>
            <div className="mt-4 flex items-center gap-3 text-small text-content-muted">
              <span className="h-3 w-3 rounded-[4px] bg-teal" />
              Elevated risk signal
              <span className="ml-3 h-3 w-3 rounded-[4px] bg-bg-secondary" />
              Stable or low signal
            </div>
          </article>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Categories reviewed</p>
            <div className="mt-5 space-y-4">
              {categories.map((category) => (
                <div key={category.name}>
                  <div className="flex items-center justify-between text-small text-content-secondary">
                    <span className="font-semibold text-content-primary">{category.name}</span>
                    <span>{category.value}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-[4px] bg-bg-secondary">
                    <div className="h-2 rounded-[4px] bg-sky-400" style={{ width: `${category.value}%` }} />
                  </div>
                  <p className="mt-2 text-small text-content-muted">{category.detail}</p>
                </div>
              ))}
            </div>
          </article>

          <div className="space-y-6">
            <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Productivity improvements</p>
              <div className="mt-5 grid gap-3">
                {productivityCards.map((card) => (
                  <div key={card.title} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-small font-semibold text-content-primary">{card.title}</p>
                        <p className="mt-1 text-small text-content-secondary">{card.detail}</p>
                      </div>
                      <span className="text-h3 font-semibold text-teal">{card.value}</span>
                    </div>
                  </div>
                ))}
              </div>
            </article>

            <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Review streaks</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
                {streaks.map((streak) => (
                  <div key={streak.label} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <p className="text-small text-content-muted">{streak.label}</p>
                    <p className="mt-2 text-h3 font-semibold text-content-primary">{streak.value}</p>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <p className="text-caption uppercase tracking-[0.18em] text-content-muted">AI impact</p>
            <div className="mt-5 rounded-[4px] border border-border bg-bg-secondary p-5">
              <p className="text-h3 font-semibold text-content-primary">Reviewers spend less time on the obvious surface area.</p>
              <p className="mt-3 text-small text-content-secondary">
                Surface is now acting as a first-pass investigator, helping teams separate low-signal churn from changes that actually deserve human attention.
              </p>
            </div>
          </article>

          <article className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Historical insights</p>
            <div className="mt-5 space-y-3">
              {historicalInsights.map((insight) => (
                <div key={insight} className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-secondary">
                  {insight}
                </div>
              ))}
            </div>
          </article>
        </section>
      </div>
    </AppShell>
  );
}
