"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Clock3, GitPullRequest, Search, ShieldAlert, Zap } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import SurfaceScore from "@/components/ui/SurfaceScore";

export type RepositoryUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

type RepositoryStatus = "Stable" | "Needs Review" | "Watchlist" | "Critical";
type FilterOption = "All" | RepositoryStatus;

interface RepositoryItem {
  name: string;
  owner: string;
  summary: string;
  status: RepositoryStatus;
  surfaceScore: number;
  health: string;
  healthDetail: string;
  lastAnalyzed: string;
  reviewCompression: string;
  timeSaved: string;
  highRiskAreas: string[];
  recentPrs: Array<{ title: string; insight: string }>;
}

const repositories: RepositoryItem[] = [
  {
    name: "api-server",
    owner: "payments-core",
    summary: "Authentication and billing flows are under active review.",
    status: "Needs Review",
    surfaceScore: 8.7,
    health: "Healthy with two watch items",
    healthDetail: "Coverage remains strong; runtime risk is concentrated in auth middleware.",
    lastAnalyzed: "12 min ago",
    reviewCompression: "82% smaller than raw diff",
    timeSaved: "4.8 hrs / week",
    highRiskAreas: ["Session refresh logic", "Retry and idempotency handlers"],
    recentPrs: [
      { title: "PR #482 — Authentication context refresh", insight: "Touches token rotation and retry flow." },
      { title: "PR #479 — Billing event reconciliation", insight: "High impact around payment completeness." },
    ],
  },
  {
    name: "web-frontend",
    owner: "experience",
    summary: "UI changes are stable, with one release-critical path to watch.",
    status: "Stable",
    surfaceScore: 7.4,
    health: "Strong release health",
    healthDetail: "Review load is concentrated in checkout and onboarding surfaces.",
    lastAnalyzed: "38 min ago",
    reviewCompression: "74% smaller than raw diff",
    timeSaved: "3.1 hrs / week",
    highRiskAreas: ["Checkout state transitions", "Feature flag rollout"],
    recentPrs: [
      { title: "PR #311 — Checkout micro-interactions", insight: "Validation and state edge cases need a quick pass." },
      { title: "PR #309 — New onboarding journey", insight: "Low-risk UI copy updates with broad surface area." },
    ],
  },
  {
    name: "mobile-app",
    owner: "product-platform",
    summary: "A small but sensitive change set is trending into release review.",
    status: "Watchlist",
    surfaceScore: 6.2,
    health: "Needs careful rollout",
    healthDetail: "Deep links and permission prompts have increased review friction.",
    lastAnalyzed: "1 hr ago",
    reviewCompression: "69% smaller than raw diff",
    timeSaved: "2.6 hrs / week",
    highRiskAreas: ["Permission handoff", "Deep-link routing"],
    recentPrs: [
      { title: "PR #206 — Push notification opt-in", insight: "Cross-platform behavior deserves manual review." },
      { title: "PR #203 — Session restore handling", insight: "Recovery paths remain risk-sensitive." },
    ],
  },
  {
    name: "data-pipeline",
    owner: "intelligence",
    summary: "Critical transformations are under active monitoring after recent schema shifts.",
    status: "Critical",
    surfaceScore: 9.2,
    health: "Needs immediate attention",
    healthDetail: "The latest changes affect warehouse joins and downstream contracts.",
    lastAnalyzed: "9 min ago",
    reviewCompression: "88% smaller than raw diff",
    timeSaved: "6.4 hrs / week",
    highRiskAreas: ["Warehouse joins", "Contract compatibility"],
    recentPrs: [
      { title: "PR #915 — Partitioned ingestion update", insight: "High blast radius across historical backfills." },
      { title: "PR #912 — Schema compatibility patch", insight: "Affects downstream report generation." },
    ],
  },
];

const statusStyles: Record<RepositoryStatus, string> = {
  Stable: "border-teal/20 bg-teal/10 text-teal",
  "Needs Review": "border-amber-500/20 bg-amber-500/10 text-amber-400",
  Watchlist: "border-sky-500/20 bg-sky-500/10 text-sky-400",
  Critical: "border-danger/20 bg-danger/10 text-danger",
};

const riskCategories = [
  { label: "Authentication", score: 9.6, color: "bg-danger" },
  { label: "Data Logic", score: 8.9, color: "bg-orange-500" },
  { label: "Payments", score: 8.1, color: "bg-teal" },
  { label: "Database", score: 7.4, color: "bg-sky-400" },
  { label: "UI / UX", score: 4.2, color: "bg-content-muted/80" },
];

const recentActivity = [
  { time: "2 min ago", title: "PR #1421 analyzed", description: "Surface found the highest risk in auth logic." },
  { time: "15 min ago", title: "PR #1419 marked safe", description: "Minimal review risk after compression." },
  { time: "1 hr ago", title: "db-schema-migration merged", description: "No new high-risk signals detected." },
];

const filterOptions: FilterOption[] = ["All", "Stable", "Needs Review", "Watchlist", "Critical"];

export default function RepositoriesContent({ user }: { user: RepositoryUser }) {
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<FilterOption>("All");
  const [selectedRepository, setSelectedRepository] = useState<RepositoryItem | null>(null);

  const filteredRepositories = useMemo(() => {
    return repositories.filter((repo) => {
      const matchesFilter = activeFilter === "All" || repo.status === activeFilter;
      const haystack = `${repo.name} ${repo.owner} ${repo.summary} ${repo.status}`.toLowerCase();
      const matchesQuery = haystack.includes(query.toLowerCase());
      return matchesFilter && matchesQuery;
    });
  }, [activeFilter, query]);

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-h2 font-semibold text-content-primary">
                Keep every connected repository in view.
              </h1>
              <p className="mt-3 text-body text-content-muted">
                Surface compresses review noise into the few changes that deserve human attention, so teams can move faster without losing confidence.
              </p>
            </div>

            <div className="rounded-[4px] border border-border bg-bg-secondary px-4 py-3 text-small text-content-muted">
              <p className="font-semibold text-content-primary">4 repositories monitored</p>
              <p className="mt-1">Latest snapshot synced 12 minutes ago</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <label className="flex min-w-[280px] items-center gap-2 rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-small text-content-muted">
              <Search size={16} strokeWidth={2} className="text-content-muted" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search repositories"
                className="w-full border-0 bg-transparent text-small text-content-primary outline-none placeholder:text-content-muted"
              />
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {filterOptions.map((option) => {
                const active = option === activeFilter;
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setActiveFilter(option)}
                    className={`rounded-[4px] border px-3 py-1.5 text-small transition-all duration-150 ${
                      active
                        ? "border-teal/20 bg-teal/10 text-teal"
                        : "border-border bg-bg-secondary text-content-muted hover:border-teal/20 hover:text-content-secondary"
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="grid gap-4 xl:grid-cols-[1.3fr_0.7fr]">
          <div className="grid gap-4">
            {filteredRepositories.map((repo) => (
              <button
                key={repo.name}
                type="button"
                onClick={() => setSelectedRepository(repo)}
                className="group rounded-[4px] border border-border bg-bg-elevated p-6 text-left shadow-card transition-colors duration-200 hover:border-teal/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.18em] ${statusStyles[repo.status]}`}>
                        {repo.status}
                      </span>
                      <span className="text-caption uppercase tracking-[0.18em] text-content-muted">
                        {repo.owner}
                      </span>
                    </div>
                    <h2 className="mt-3 text-card-title font-semibold text-content-primary">{repo.name}</h2>
                    <p className="mt-2 max-w-2xl text-small text-content-muted">{repo.summary}</p>
                  </div>
                  <SurfaceScore score={repo.surfaceScore} size="md" />
                </div>

                <div className="mt-6 grid gap-3 lg:grid-cols-2">
                  <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Repository health</p>
                    <p className="mt-2 text-small font-medium text-content-primary">{repo.health}</p>
                    <p className="mt-2 text-small text-content-muted">{repo.healthDetail}</p>
                  </div>
                  <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Review compression</p>
                    <p className="mt-2 text-small font-medium text-content-primary">{repo.reviewCompression}</p>
                    <div className="mt-3 flex items-center gap-2 text-small text-content-muted">
                      <Clock3 size={14} strokeWidth={2} />
                      {repo.timeSaved}
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-4 text-small text-content-muted">
                  <span className="flex items-center gap-1.5">
                    <GitPullRequest size={16} strokeWidth={2} />
                    12 open PRs
                  </span>
                  <span className="flex items-center gap-1.5">
                    <ShieldAlert size={16} strokeWidth={2} />
                    3 high-risk areas
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Zap size={16} strokeWidth={2} />
                    Last analyzed {repo.lastAnalyzed}
                  </span>
                </div>
              </button>
            ))}
          </div>

          <aside className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
            <div>
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Overview</p>
              <h2 className="mt-2 text-card-title font-semibold text-content-primary">Repository posture</h2>
            </div>

            <div className="mt-6 space-y-4">
              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <div className="flex items-center gap-4">
                  <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-bg-primary ring-2 ring-teal/20">
                    <div
                      className="absolute inset-0 rounded-full"
                      style={{
                        background: "conic-gradient(#42F5C8 0deg 295deg, rgba(66,245,200,0.12) 295deg 360deg)",
                      }}
                    />
                    <div className="relative flex h-16 w-16 items-center justify-center rounded-full bg-bg-secondary">
                      <div className="text-center">
                        <p className="text-h3 font-semibold text-content-primary">8.2</p>
                        <p className="text-small text-content-muted">/10</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex-1">
                    <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Surface score</p>
                    <p className="mt-3 text-h3 font-semibold text-content-primary">Good</p>
                    <p className="mt-2 text-small text-content-muted">
                      Your codebase is healthy. Keep attention on the critical changes.
                    </p>
                    <div className="mt-4 flex items-center gap-2 text-small text-content-muted">
                      <span className="h-2 w-2 rounded-full bg-teal" />
                      0.6 vs last 7 days
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <div className="flex items-center justify-between">
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Top risk categories</p>
                  <span className="text-small text-content-muted">Score</span>
                </div>
                <div className="mt-4 space-y-3">
                  {riskCategories.map((category) => (
                    <div key={category.label}>
                      <div className="flex items-center justify-between text-small text-content-primary">
                        <span>{category.label}</span>
                        <span>{category.score.toFixed(1)}</span>
                      </div>
                      <div className="mt-2 h-2 overflow-hidden rounded-[4px] bg-border">
                        <div
                          className={`${category.color} h-2 rounded-[4px]`}
                          style={{ width: `${(category.score / 10) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <div className="flex items-center justify-between">
                  <p className="text-small font-semibold text-content-primary">AI insight</p>
                  <span className="text-caption text-content-muted">2 min ago</span>
                </div>
                <p className="mt-3 text-small text-content-muted">
                  2 PRs modify authentication logic across multiple services. Review them before deployment.
                </p>
                <button className="mt-4 inline-flex items-center justify-center rounded-[4px] border border-teal/20 bg-teal/10 px-3 py-2 text-small font-medium text-teal transition-colors duration-150 hover:bg-teal/20">
                  View AI Report
                </button>
              </div>

              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <p className="text-small font-semibold text-content-primary">Recent activity</p>
                <div className="mt-4 space-y-3">
                  {recentActivity.map((item) => (
                    <div key={item.title} className="rounded-[4px] border border-border bg-bg-primary p-3">
                      <p className="text-small font-medium text-content-primary">{item.title}</p>
                      <p className="mt-1 text-small text-content-muted">{item.description}</p>
                      <p className="mt-2 text-xs uppercase tracking-[0.18em] text-content-muted">{item.time}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {selectedRepository && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button
            type="button"
            aria-label="Close repository details"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setSelectedRepository(null)}
          />
          <div className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-bg-primary p-6 shadow-[0_16px_80px_rgba(0,0,0,0.35)] transition-all duration-300 ease-out">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-[4px] border px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.18em] ${statusStyles[selectedRepository.status]}`}>
                    {selectedRepository.status}
                  </span>
                  <span className="text-caption uppercase tracking-[0.18em] text-content-muted">
                    {selectedRepository.owner}
                  </span>
                </div>
                <h2 className="mt-3 text-h3 font-semibold text-content-primary">{selectedRepository.name}</h2>
                <p className="mt-2 text-small text-content-muted">{selectedRepository.summary}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRepository(null)}
                className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted transition-colors duration-150 hover:bg-bg-hover"
              >
                Close
              </button>
            </div>

            <div className="mt-6 rounded-[4px] border border-border bg-bg-elevated p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Surface score</p>
                  <p className="mt-2 text-h3 font-semibold text-content-primary">{selectedRepository.surfaceScore.toFixed(1)}/10</p>
                </div>
                <SurfaceScore score={selectedRepository.surfaceScore} size="lg" />
              </div>
            </div>

            <div className="mt-6 grid gap-3">
              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Last analysis</p>
                <p className="mt-2 text-small font-medium text-content-primary">{selectedRepository.lastAnalyzed}</p>
              </div>
              <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Time saved</p>
                <p className="mt-2 text-small font-medium text-content-primary">{selectedRepository.timeSaved}</p>
              </div>
            </div>

            <div className="mt-6">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">High-risk areas</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {selectedRepository.highRiskAreas.map((area) => (
                  <span key={area} className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5 text-small text-content-secondary">
                    {area}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-6">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Recent PRs</p>
              <div className="mt-3 space-y-3">
                {selectedRepository.recentPrs.map((pr) => (
                  <div key={pr.title} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-small font-medium text-content-primary">{pr.title}</p>
                      <ArrowUpRight size={16} strokeWidth={2} className="text-content-muted" />
                    </div>
                    <p className="mt-2 text-small text-content-muted">{pr.insight}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
