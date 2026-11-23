"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, Filter, Search } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { FilterSelect } from "@/components/ui/FilterSelect";
import { buildReportHref } from "@/lib/github/report-href";

function GridIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
      <rect x="14.5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="14.5" y="14.5" width="7" height="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="2.5" y="2.5" width="7" height="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <rect x="2.5" y="14.5" width="7" height="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

function ListIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true" focusable="false">
      <path d="M10 11L3 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M10 16H3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M14 13.5L16.1 16L20 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 6L13.5 6M20 6L17.75 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
import type { AuthenticatedGitHubData } from "@/lib/github/catalog";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";

export type RepositoryUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

type RepositoryFilter = "all" | "needs_attention" | "active" | "no_open_prs" | "recently_analyzed";
type RepositoryView = "grid" | "list";

type RepositoryInsight = {
  repository: AuthenticatedGitHubData["repositories"][number];
  openPullRequests: AuthenticatedGitHubData["pullRequests"];
  attention: {
    must_review: number;
    review: number;
    skim: number;
    ignore: number;
    hasSignal: boolean;
  };
  lastUpdated: string | null;
  lastAnalyzed: string | null;
  analysisState: "Analyzed recently" | "Awaiting analysis" | "Needs context" | "No open PRs";
  signalLabel: "HIGH ATTENTION" | "MEDIUM ATTENTION" | "QUIET";
  reason: string;
};

function formatDate(value: string | null | undefined) {
  if (!value) return "No activity";
  return new Date(value).toLocaleDateString("en-US", { timeZone: "UTC" });
}

function formatRelativeAge(value: string | null | undefined, nowMs: number) {
  if (!value) return "Not analyzed";
  const deltaMs = nowMs - new Date(value).getTime();
  const minutes = Math.max(1, Math.round(deltaMs / 60000));

  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function AttentionRatioBar({
  attention,
  className = "",
}: {
  attention: RepositoryInsight["attention"];
  className?: string;
}) {
  const teal = attention.skim + attention.ignore;
  const yellow = attention.review;
  const red = attention.must_review;
  const total = teal + yellow + red;
  const segments = [
    { value: teal, color: "bg-teal" },
    { value: yellow, color: "bg-warning" },
    { value: red, color: "bg-[#ff0066]" },
  ];
  const icons = [
    { src: "/tick-double-svgrepo-com.svg", color: "bg-teal" },
    { src: "/review-screen-svgrepo-com.svg", color: "bg-warning" },
    { src: "/risk-skull.svg", color: "bg-[#ff0066]" },
  ];

  return (
    <div
      className={`group/ratio relative grid h-3 w-full grid-cols-3 items-center gap-6 pr-6 ${className}`}
      style={{
        gridTemplateColumns: total > 0
          ? `${teal}fr ${yellow}fr ${red}fr`
          : "repeat(3, minmax(0, 1fr))",
      }}
      role="img"
      aria-label={total > 0
        ? `Attention ratio: ${teal} low attention, ${yellow} review, ${red} must review`
        : "Attention ratio: no analyzed pull requests"}
      tabIndex={0}
    >
      {segments.map((segment, index) => {
        const marker = icons[index];

        return (
          <span
            key={segment.color}
            className={`relative h-0.5 rounded-full ${segment.color}`}
          >
            <span
              aria-hidden="true"
              className={`absolute -right-[18px] top-1/2 z-10 h-3 w-3 -translate-y-1/2 ${marker.color}`}
              style={{
                maskImage: `url(${marker.src})`,
                maskPosition: "center",
                maskRepeat: "no-repeat",
                maskSize: "contain",
                WebkitMaskImage: `url(${marker.src})`,
                WebkitMaskPosition: "center",
                WebkitMaskRepeat: "no-repeat",
                WebkitMaskSize: "contain",
              }}
            />
          </span>
        );
      })}
      <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-3 w-72 -translate-x-1/2 rounded-[4px] border border-border bg-bg-elevated p-3 text-left opacity-0 shadow-dialog transition-opacity duration-150 group-hover/ratio:opacity-100 group-focus/ratio:opacity-100">
        <p className="text-[0.62rem] uppercase tracking-[0.16em] text-content-muted">Attention mix</p>
        <div className="mt-2 grid grid-cols-3 gap-3 text-small">
          <div>
            <p className="text-teal">Low attention</p>
            <p className="mt-0.5 text-content-primary">{teal}</p>
          </div>
          <div>
            <p className="text-warning">Review</p>
            <p className="mt-0.5 text-content-primary">{yellow}</p>
          </div>
          <div>
            <p className="text-[#ff0066]">Must review</p>
            <p className="mt-0.5 text-content-primary">{red}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function getSeverityBucket(finding: SurfaceAnalysisResult["findings"][number]) {
  if (finding.severity === "critical" || finding.severity === "high") return "must_review";
  if (finding.severity === "medium") return "review";
  return "skim";
}

function getAnalysisAttentionCounts(analysis: SurfaceAnalysisResult) {
  if (analysis.attention) {
    return {
      must_review: analysis.attention.counts.mustReview,
      review: analysis.attention.counts.review,
      skim: analysis.attention.counts.skim,
      ignore: analysis.attention.counts.ignore,
    };
  }

  return analysis.findings.reduce(
    (counts, finding) => {
      counts[getSeverityBucket(finding)] += 1;
      return counts;
    },
    { must_review: 0, review: 0, skim: 0, ignore: 0 },
  );
}

function deriveRepoInsight(
  repository: AuthenticatedGitHubData["repositories"][number],
  pullRequests: AuthenticatedGitHubData["pullRequests"],
  analysisMap: Record<string, SurfaceAnalysisResult | null>,
): RepositoryInsight {
  const repositoryPullRequests = pullRequests.filter(
    (pullRequest) => pullRequest.repositoryFullName === repository.fullName,
  );
  const openPullRequests = repositoryPullRequests.filter((pullRequest) => pullRequest.state === "open");

  const attention = {
    must_review: 0,
    review: 0,
    skim: 0,
    ignore: 0,
    hasSignal: false,
  };

  let lastAnalyzed: string | null = null;
  const findingsByCategory = new Map<string, number>();

  for (const analysis of Object.entries(analysisMap)
    .filter(([key, value]) => key.startsWith(`${repository.fullName}#`) && value)
    .map(([, value]) => value as SurfaceAnalysisResult)) {
    if (!analysis) continue;

    if (!lastAnalyzed || new Date(analysis.analyzedAt).getTime() > new Date(lastAnalyzed).getTime()) {
      lastAnalyzed = analysis.analyzedAt;
    }

    const counts = getAnalysisAttentionCounts(analysis);
    for (const bucket of ["must_review", "review", "skim", "ignore"] as const) {
      attention[bucket] += counts[bucket];
    }
    attention.hasSignal = attention.must_review + attention.review + attention.skim + attention.ignore > 0;

    for (const finding of analysis.findings) {
      const category = finding.category;
      findingsByCategory.set(category, (findingsByCategory.get(category) ?? 0) + 1);
    }
  }

  const reason = attention.hasSignal
    ? Array.from(findingsByCategory.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, 2)
        .map(([category, count]) => `${category.replace(/_/g, " ")} (${count})`)
        .join(" · ")
    : "Surface has not identified an active attention signal in this repository yet.";

  const lastUpdated = openPullRequests.length > 0
    ? openPullRequests.reduce<string | null>((latest, current) => {
        if (!latest) return current.updatedAt;
        return new Date(current.updatedAt).getTime() > new Date(latest).getTime() ? current.updatedAt : latest;
      }, null)
    : repository.updatedAt;

  let analysisState: RepositoryInsight["analysisState"] = "No open PRs";
  if (lastAnalyzed) {
    analysisState = "Analyzed recently";
  } else if (openPullRequests.length > 0) {
    analysisState = "Awaiting analysis";
    if (attention.hasSignal) {
      analysisState = "Needs context";
    }
  }

  let signalLabel: RepositoryInsight["signalLabel"] = "QUIET";
  if (attention.must_review > 0) {
    signalLabel = "HIGH ATTENTION";
  } else if (attention.review > 0 || attention.skim > 0) {
    signalLabel = "MEDIUM ATTENTION";
  }

  return {
    repository,
    openPullRequests,
    attention,
    lastUpdated,
    lastAnalyzed,
    analysisState,
    signalLabel,
    reason,
  };
}

export default function RepositoriesContent({
  user,
  data,
  analysisMap,
  repositoryAnalysisMap = analysisMap,
  availableRepositories = data.repositories,
  selectedContextRepository = null,
}: {
  user: RepositoryUser;
  data: AuthenticatedGitHubData;
  analysisMap: Record<string, SurfaceAnalysisResult | null>;
  repositoryAnalysisMap?: Record<string, SurfaceAnalysisResult | null>;
  availableRepositories?: AuthenticatedGitHubData["repositories"];
  selectedContextRepository?: AuthenticatedGitHubData["repositories"][number] | null;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<RepositoryFilter>("all");
  const [view, setView] = useState<RepositoryView>("grid");
  const [asOfMs] = useState(() => Date.now());
  const [selectedRepository, setSelectedRepository] = useState<AuthenticatedGitHubData["repositories"][number] | null>(null);

  const repositoryInsights = useMemo(
    () => data.repositories.map((repository) => deriveRepoInsight(repository, data.pullRequests, repositoryAnalysisMap)),
    [data.pullRequests, data.repositories, repositoryAnalysisMap],
  );

  const filteredRepositories = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return repositoryInsights.filter((insight) => {
      const matchesQuery =
        normalizedQuery.length === 0 ||
        `${insight.repository.fullName} ${insight.repository.owner} ${insight.repository.description ?? ""}`
          .toLowerCase()
          .includes(normalizedQuery);

      if (!matchesQuery) return false;

      switch (filter) {
        case "needs_attention":
          return insight.attention.must_review > 0 || insight.attention.review > 0;
        case "active":
          return insight.openPullRequests.length > 0;
        case "no_open_prs":
          return insight.openPullRequests.length === 0;
        case "recently_analyzed":
          return Boolean(insight.lastAnalyzed && asOfMs - new Date(insight.lastAnalyzed).getTime() < 1000 * 60 * 60 * 24 * 7);
        default:
          return true;
      }
    });
  }, [asOfMs, filter, query, repositoryInsights]);

  const totalOpenPrs = data.pullRequests.filter((pullRequest) => pullRequest.state === "open").length;
  const reposNeedingAttention = repositoryInsights.filter(
    (insight) => insight.attention.must_review > 0 || insight.attention.review > 0,
  ).length;
  const analyzedRepos = repositoryInsights.filter((insight) => Boolean(insight.lastAnalyzed)).length;

  const selectedInsight = selectedRepository
    ? repositoryInsights.find((insight) => insight.repository.fullName === selectedRepository.fullName) ?? null
    : null;

  const contributorStack = (
    repository: AuthenticatedGitHubData["repositories"][number],
    openPrs: number,
  ) => {
    const contributors = (repository as AuthenticatedGitHubData["repositories"][number] & { contributors?: Array<{ login: string; avatarUrl: string | null }> }).contributors ?? [];
    const visible = contributors.slice(0, 3);
    const hiddenCount = Math.max(0, contributors.length - visible.length);

    return (
      <div className="flex items-center justify-between gap-3 pt-4">
        <div className="flex items-center">
          <div className="flex -space-x-2">
            {visible.map((contributor) => (
              <img
                key={contributor.login}
                src={contributor.avatarUrl ?? `https://github.com/${contributor.login}.png`}
                alt={`${contributor.login} avatar`}
                className="h-7 w-7 rounded-full border border-bg-primary bg-bg-secondary object-cover"
              />
            ))}
            {hiddenCount > 0 ? (
              <div className="flex h-7 w-7 items-center justify-center rounded-full border border-bg-primary bg-bg-secondary text-[0.55rem] font-medium text-content-muted">
                +{hiddenCount}
              </div>
            ) : null}
          </div>
        </div>
        <div className="text-small text-content-muted">{openPrs} open PRs</div>
      </div>
    );
  };

  return (
    <AppShell user={user} repositories={availableRepositories} selectedRepository={selectedContextRepository}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card sm:p-8">
          <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-3xl">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Repositories</p>
              <h1 className="mt-3 text-h2 font-semibold text-content-primary">Your connected codebases</h1>
              <p className="mt-2 text-body text-content-secondary">Your connected codebases and their current review surface.</p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
              <div className="relative z-20 flex w-full items-center rounded-[4px] border border-border bg-bg-secondary text-caption text-content-muted shadow-[inset_0_0_0_1px_rgba(255,255,255,0.02)] sm:w-1/2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-content-muted" />
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search repositories"
                    className="h-9 w-full border-0 bg-transparent pl-8 pr-2.5 text-caption text-content-primary placeholder:text-content-muted focus:outline-none"
                    aria-label="Search repositories by name, owner, or description"
                  />
                </div>
                <div className="flex h-9 items-center border-l border-border bg-transparent pl-1.5 pr-1.5 text-content-muted">
                  <Filter size={13} className="mr-1.5" />
                  <FilterSelect
                    value={filter}
                    label="Filter repositories"
                    onChange={(value: string) => setFilter(value as RepositoryFilter)}
                    options={[
                      { value: "all", label: "All" },
                      { value: "needs_attention", label: "Needs attention" },
                      { value: "active", label: "Active" },
                      { value: "no_open_prs", label: "No open PRs" },
                      { value: "recently_analyzed", label: "Recently analyzed" },
                    ]}
                    className="min-w-[112px] rounded-none border-0 bg-transparent px-0 py-0 text-caption shadow-none hover:bg-transparent focus:border-0"
                  />
                </div>
              </div>

              <div className="flex h-9 shrink-0 overflow-hidden rounded-[4px] border border-border bg-bg-secondary p-0.5" title="Choose repository view">
                {([
                  { value: "list", label: "List", icon: <ListIcon className="h-4 w-4" /> },
                  { value: "grid", label: "Grid", icon: <GridIcon className="h-4 w-4" /> },
                ] as const).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setView(option.value)}
                    className={`flex h-full items-center justify-center gap-1.5 rounded-[4px] px-2 transition-colors ${
                      view === option.value ? "bg-bg-elevated text-content-primary shadow-sm" : "text-content-muted hover:text-content-primary"
                    }`}
                    aria-pressed={view === option.value}
                    title={option.label}
                  >
                    {option.icon}
                    <span className="text-caption">{option.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <div className="rounded-[4px] border border-border bg-bg-elevated px-4 py-3 text-small text-content-secondary shadow-card">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium text-content-primary">{data.repositories.length} repositories</span>
            <span>·</span>
            <span>{totalOpenPrs} open PRs</span>
            <span>·</span>
            <span>{reposNeedingAttention} need attention</span>
            <span>·</span>
            <span>{analyzedRepos} analyzed</span>
          </div>
        </div>

        {!data.github.available ? (
          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 text-small text-content-muted shadow-card">
            {data.github.reason === "github_error"
              ? "GitHub data could not be retrieved right now."
              : "Your GitHub session needs to be refreshed. Sign in again to continue."}
          </section>
        ) : filteredRepositories.length === 0 ? (
          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 text-small text-content-muted shadow-card">
            {query ? "No repositories match the current search and filter." : "No repositories are connected yet."}
          </section>
        ) : (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-card-title font-semibold text-content-primary">Your repositories</h2>
              <p className="text-small text-content-muted">Surface continuously evaluates changes against repository context.</p>
            </div>

            <div className={view === "list" ? "space-y-2" : "grid gap-4 md:grid-cols-2 xl:grid-cols-3"}>
              {filteredRepositories.map((insight) => {
                const { repository, openPullRequests, attention, lastUpdated, lastAnalyzed, analysisState, signalLabel } = insight;
                const isSelected = selectedRepository?.fullName === repository.fullName;
                const isListView = view === "list";

                return (
                  <button
                    key={repository.id}
                    type="button"
                    onClick={() => setSelectedRepository(repository)}
                    className={`group w-full text-left transition-all duration-150 hover:border-teal/30 hover:bg-bg-secondary/40 ${
                      isListView
                        ? `grid min-w-0 grid-cols-1 gap-3 rounded-[4px] border border-border bg-bg-elevated px-4 py-3.5 md:grid-cols-[minmax(0,1.35fr)_minmax(112px,0.55fr)_minmax(0,220px)_minmax(0,0.9fr)] md:items-center md:gap-4 ${isSelected ? "border-teal/40 bg-bg-secondary" : ""}`
                        : `flex aspect-square flex-col rounded-[4px] border p-5 ${isSelected ? "border-teal/40 bg-bg-secondary" : "border-border bg-bg-elevated"}`
                    }`}
                    aria-label={`Open repository details for ${repository.fullName}`}
                  >
                    {isListView ? (
                      <>
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-[0.7rem] font-semibold text-content-primary">
                            {repository.name.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[0.62rem] uppercase tracking-[0.16em] text-content-muted">{repository.owner}</span>
                              <span className="text-content-muted">/</span>
                              <span className="text-small font-medium text-content-primary">{repository.name}</span>
                              <span className="rounded-[3px] border border-border px-1.5 py-0.5 text-[0.55rem] uppercase tracking-[0.12em] text-content-muted">{repository.isPrivate ? "Private" : "Public"}</span>
                            </div>
                            <p className="mt-1 line-clamp-1 text-small text-content-secondary">
                              {repository.description || "No description provided by GitHub."}
                            </p>
                          </div>
                        </div>

                        <div className="flex min-w-0 items-center justify-between gap-2 text-small text-content-primary">
                          <span className="inline-flex items-center gap-1.5"><span className="inline-flex h-2 w-2 rounded-full bg-teal" />{attention.skim + attention.ignore}</span>
                          <span className="inline-flex items-center gap-1.5"><span className="inline-flex h-2 w-2 rounded-full bg-warning" />{attention.review}</span>
                          <span className="inline-flex items-center gap-1.5"><span className="inline-flex h-2 w-2 rounded-full bg-[#ff0066]" />{attention.must_review}</span>
                        </div>

                        <AttentionRatioBar attention={attention} className="w-full max-w-none" />

                        <div className="flex min-w-0 items-center justify-between gap-3 text-small md:justify-end md:text-right">
                          <div><span className="text-content-primary">{openPullRequests.length} PRs</span>
                          <div className="text-content-muted">{analysisState}</div>
                          </div>
                          <span className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1 text-[0.58rem] font-medium uppercase tracking-[0.12em] text-content-primary">{signalLabel}</span>
                          <ArrowUpRight size={15} className="shrink-0 text-content-muted" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex flex-1 flex-col gap-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[4px] border border-border bg-bg-secondary text-[0.72rem] font-semibold text-content-primary">
                                {repository.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2 text-[0.62rem] uppercase tracking-[0.16em] text-content-muted">
                                  <span>{repository.owner}</span>
                                  <span>/</span>
                                  <span>{repository.name}</span>
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-small text-content-muted">
                                  <span>{repository.isPrivate ? "Private" : "Public"}</span>
                                  <span>·</span>
                                  <span>{openPullRequests.length} open PRs</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-2 text-content-muted">
                              <span className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1 text-[0.62rem] font-medium uppercase tracking-[0.14em] text-content-primary">
                                {signalLabel}
                              </span>
                              <ArrowUpRight size={15} />
                            </div>
                          </div>

                          <p className="line-clamp-4 min-h-[4.5rem] text-small leading-6 text-content-secondary">
                            {repository.description || "No description provided by GitHub."}
                          </p>
                          <AttentionRatioBar attention={attention} />
                          {contributorStack(repository, openPullRequests.length)}
                        </div>

                        <div className="mt-auto grid gap-4 border-t border-border pt-4 sm:grid-cols-[1.2fr_1.1fr_0.9fr]">
                          <div>
                            <p className="text-[0.62rem] uppercase tracking-[0.16em] text-content-muted">Activity</p>
                            <p className="mt-2 text-small text-content-primary">{openPullRequests.length} PRs</p>
                            <p className="mt-1 text-small text-content-muted">Updated {formatRelativeAge(lastUpdated, asOfMs)}</p>
                          </div>

                          <div>
                            <p className="text-[0.62rem] uppercase tracking-[0.16em] text-content-muted">Analysis</p>
                            <p className="mt-2 text-small text-content-primary">{analysisState}</p>
                            <p className="mt-1 text-small text-content-muted">{lastAnalyzed ? `Last analyzed ${formatRelativeAge(lastAnalyzed, asOfMs)}` : "No analysis yet"}</p>
                          </div>
                        </div>
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {selectedInsight ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="Close repository details" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedRepository(null)} />
          <aside className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-bg-primary p-6 shadow-[0_16px_80px_rgba(0,0,0,0.35)]">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-5">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{selectedInsight.repository.owner}</p>
                <h2 className="mt-2 text-h3 font-semibold text-content-primary">{selectedInsight.repository.name}</h2>
                <p className="mt-2 text-small text-content-secondary">{selectedInsight.repository.description || "No description provided by GitHub."}</p>
              </div>
              <button type="button" onClick={() => setSelectedRepository(null)} className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">
                Close
              </button>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2 text-small text-content-muted">
              <span className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1">{selectedInsight.repository.isPrivate ? "Private" : "Public"}</span>
              <span className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1">{selectedInsight.openPullRequests.length} open PRs</span>
              <span className="rounded-[4px] border border-border bg-bg-secondary px-2 py-1">Last activity {formatRelativeAge(selectedInsight.lastUpdated, asOfMs)}</span>
              <a href={selectedInsight.repository.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-bg-secondary px-2 py-1 text-teal hover:underline">
                GitHub <ArrowUpRight size={14} />
              </a>
            </div>

            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              <StatPill label="Must review" value={String(selectedInsight.attention.must_review)} accent="red" />
              <StatPill label="Review" value={String(selectedInsight.attention.review)} accent="orange" />
              <StatPill label="Skim" value={String(selectedInsight.attention.skim)} accent="amber" />
            </div>

            <div className="mt-6 rounded-[4px] border border-border bg-bg-elevated p-4">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Why Surface is watching</p>
              <p className="mt-3 text-small text-content-secondary">{selectedInsight.reason}</p>
            </div>

            <div className="mt-6 flex-1 overflow-y-auto">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Open pull requests</p>
                <span className="text-small text-content-muted">{selectedInsight.openPullRequests.length}</span>
              </div>
              <div className="space-y-3">
                {selectedInsight.openPullRequests.length === 0 ? (
                  <div className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">
                    No open pull requests currently visible for this repository.
                  </div>
                ) : (
                  selectedInsight.openPullRequests.map((pullRequest) => {
                    const analysis = analysisMap[`${pullRequest.repositoryFullName}#${pullRequest.number}`] ?? null;
                    const severity = analysis?.findings.some((finding) => finding.severity === "critical" || finding.severity === "high")
                      ? "Must review"
                      : analysis && analysis.findings.length > 0
                        ? "Review"
                        : analysis
                          ? "Skim"
                          : "Not analyzed";

                    return (
                      <a
                        key={pullRequest.id}
                        href={buildReportHref(pullRequest)}
                        className="block rounded-[4px] border border-border bg-bg-secondary p-4 transition-colors hover:border-teal/30"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-small font-medium text-content-primary">#{pullRequest.number} {pullRequest.title}</p>
                            <p className="mt-2 text-small text-content-muted">
                              by {pullRequest.author ?? "Unknown author"} · {formatDate(pullRequest.updatedAt)}
                            </p>
                          </div>
                          <ArrowUpRight size={15} className="shrink-0 text-content-muted" />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2 text-small text-content-muted">
                          <span>{severity}</span>
                          <span>·</span>
                          <span>{analysis ? `${analysis.findings.length} findings` : "No analysis"}</span>
                          <span>·</span>
                          <span>{analysis ? `Context ${analysis.context.complete ? "complete" : "limited"}` : "Awaiting analysis"}</span>
                        </div>
                      </a>
                    );
                  })
                )}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </AppShell>
  );
}

function StatPill({ label, value, accent }: { label: string; value: string; accent: "red" | "orange" | "amber" }) {
  const palette = {
    red: "border-[#ff0066]/30 bg-[#ff0066]/10 text-[#ff0066]",
    orange: "border-orange-500/30 bg-orange-500/10 text-orange-200",
    amber: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  } as const;

  return (
    <div className={`rounded-[4px] border p-3 ${palette[accent]}`}>
      <div className="text-caption uppercase tracking-[0.14em]">{label}</div>
      <div className="mt-2 text-h4 font-semibold">{value}</div>
    </div>
  );
}
