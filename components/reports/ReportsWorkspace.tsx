"use client";

import Link from "next/link";
import { ArrowUpRight, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { buildReportHref } from "@/lib/github/report-href";
import { FilterSelect } from "@/components/ui/FilterSelect";

type Decision = "must_review" | "review" | "skim" | "ignore";

type ReportRecord = {
  pullRequest: {
    id: string;
    number: number;
    title: string;
    repositoryOwner: string;
    repositoryName: string;
    repositoryFullName: string;
    author: string | null;
    state: "open" | "closed";
    updatedAt: string;
    url: string;
  };
  status: "not_analyzed" | "analyzing" | "complete" | "failed" | "incomplete";
  findings: number;
  summary: string | null;
  decision: Decision;
  categories: string[];
};

const decisions: Record<Decision, { label: string; marker: string; text: string }> = {
  must_review: { label: "Must review", marker: "bg-[#FF0066]", text: "text-[#FF0066]" },
  review: { label: "Review", marker: "bg-amber-300", text: "text-amber-200" },
  skim: { label: "Skim", marker: "bg-teal", text: "text-teal" },
  ignore: { label: "Ignore", marker: "bg-content-muted", text: "text-content-muted" },
};

function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 60) return `${minutes || 1}m ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1440)}d ago`;
}

function RefreshSpinner({ refreshing }: { refreshing: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className={`block h-[18px] w-[18px] ${refreshing ? "is-refreshing" : ""}`}
      aria-hidden="true"
      focusable="false"
    >
      <style>{`
        @keyframes refresh-spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }

        .refresh-icon {
          transform-box: fill-box;
          transform-origin: center;
          display: block;
        }

        .is-refreshing svg,
        .is-refreshing .refresh-icon {
          animation: refresh-spin 2s linear infinite;
          transform-origin: center;
        }
      `}</style>
      <path
        className="refresh-icon"
        fill="currentColor"
        d="M27.1 14.313V5.396L24.158 8.34c-2.33-2.325-5.033-3.503-8.11-3.503C9.902 4.837 4.901 9.847 4.899 16c.001 6.152 5.003 11.158 11.15 11.16 4.276 0 9.369-2.227 10.836-8.478l.028-.122h-3.23l-.022.068c-1.078 3.242-4.138 5.421-7.613 5.421a8 8 0 0 1-5.691-2.359A7.993 7.993 0 0 1 8 16.001c0-4.438 3.611-8.049 8.05-8.049 2.069 0 3.638.58 5.924 2.573l-3.792 3.789H27.1z"
      />
    </svg>
  );
}

export function ReportsWorkspace({ records }: { records: ReportRecord[] }) {
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [repository, setRepository] = useState("all");
  const [decisionFilter, setDecisionFilter] = useState<"all" | Decision>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "complete" | "not_analyzed">("all");
  const [query, setQuery] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  const repositoriesForFilter = Array.from(new Set(records.map((record) => record.pullRequest.repositoryFullName))).sort();
  const normalizedQuery = query.trim().toLowerCase();
  const filteredRecords = records.filter((record) => {
    if (repository !== "all" && record.pullRequest.repositoryFullName !== repository) return false;
    if (decisionFilter !== "all" && record.decision !== decisionFilter) return false;
    if (statusFilter !== "all" && record.status !== statusFilter) return false;
    if (!normalizedQuery) return true;
    return [
      record.pullRequest.title,
      record.pullRequest.repositoryFullName,
      record.pullRequest.author ?? "",
      String(record.pullRequest.number),
      record.summary ?? "",
      ...record.categories,
    ].join(" ").toLowerCase().includes(normalizedQuery);
  });

  const analyzed = filteredRecords.filter((record) => record.status === "complete");
  const priority = analyzed.filter((record) => record.decision === "must_review" || record.decision === "review");
  const counts = {
    must_review: analyzed.filter((record) => record.decision === "must_review").length,
    review: analyzed.filter((record) => record.decision === "review").length,
    skim: analyzed.filter((record) => record.decision === "skim").length,
    ignore: analyzed.filter((record) => record.decision === "ignore").length,
  };
  const attentionLoad = analyzed.length ? Math.round((priority.length / analyzed.length) * 100) : 0;
  const queue = [...priority].sort((left, right) => (left.decision === right.decision ? right.findings - left.findings : left.decision === "must_review" ? -1 : 1));
  const recent = [...analyzed].sort((left, right) => new Date(right.pullRequest.updatedAt).getTime() - new Date(left.pullRequest.updatedAt).getTime()).slice(0, 5);
  const latestUpdatedAt = recent[0]?.pullRequest.updatedAt ?? records[0]?.pullRequest.updatedAt ?? null;
  const repositories = Object.values(analyzed.reduce<Record<string, { name: string; priority: number; total: number }>>((all, record) => {
    const key = record.pullRequest.repositoryFullName;
    const current = all[key] ?? { name: key, priority: 0, total: 0 };
    current.total += 1;
    if (record.decision === "must_review" || record.decision === "review") current.priority += 1;
    all[key] = current;
    return all;
  }, {})).sort((left, right) => right.priority - left.priority || right.total - left.total).slice(0, 4);
  const signalCounts = analyzed.flatMap((record) => record.categories).reduce<Record<string, number>>((all, signal) => ({ ...all, [signal]: (all[signal] ?? 0) + 1 }), {});
  const signals = Object.entries(signalCounts).sort((left, right) => right[1] - left[1]).slice(0, 5);

  const hasFilters = repository !== "all" || decisionFilter !== "all" || statusFilter !== "all" || Boolean(query);
  const resetFilters = () => {
    setRepository("all");
    setDecisionFilter("all");
    setStatusFilter("all");
    setQuery("");
  };
  const refresh = () => {
    setRefreshing(true);
    router.refresh();
    window.setTimeout(() => setRefreshing(false), 500);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-2 py-3 sm:px-4 lg:px-6">
      <header className="flex flex-col gap-5 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h1 className="text-h2 font-semibold text-content-primary">Attention</h1><p className="text-small text-content-secondary">The changes most likely to require your judgment.</p></div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-small">
          <FilterSelect
            value={repository}
            label="Filter reports by repository"
            onChange={setRepository}
            options={[
              { value: "all", label: "All repositories" },
              ...repositoriesForFilter.map((name) => ({ value: name, label: name })),
            ]}
          />

          <FilterSelect
            value={decisionFilter}
            label="Filter reports by attention level"
            onChange={(value) => setDecisionFilter(value as "all" | Decision)}
            options={[
              { value: "all", label: "All attention" },
              ...(Object.keys(decisions) as Decision[]).map((decision) => ({ value: decision, label: decisions[decision].label })),
            ]}
          />

          <button
            type="button"
            aria-label="Show status filters"
            aria-pressed={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
            title="Show status filters"
            className={`rounded-[4px] border p-1.5 transition ${filtersOpen ? "border-teal/40 bg-bg-secondary text-teal" : "border-border bg-bg-secondary text-content-muted hover:border-teal/40 hover:bg-bg-elevated hover:text-content-primary"}`}
          >
            <SlidersHorizontal size={15} />
          </button>

          <button
            type="button"
            aria-label="Refresh reports"
            onClick={refresh}
            title="Refresh reports"
            className="rounded-[4px] border border-border bg-bg-secondary p-1.5 text-teal transition hover:border-teal/40 hover:bg-bg-elevated"
          >
            <RefreshSpinner refreshing={refreshing} />
          </button>

          <span className="ml-1 flex items-center gap-2 text-content-muted" title="Latest GitHub update">
            <span className="h-1.5 w-1.5 rounded-[4px] bg-teal" />
            {latestUpdatedAt ? `Updated ${relativeTime(latestUpdatedAt)}` : "No recent activity"}
          </span>
        </div>
      </header>

      {filtersOpen || hasFilters ? <div className="flex flex-wrap items-center gap-2 border-b border-border py-3 text-small"><label className="text-content-muted" htmlFor="status-filter">Status</label><FilterSelect label="Filter reports by status" value={statusFilter} onChange={(value) => setStatusFilter(value as "all" | "complete" | "not_analyzed")} options={[{ value: "all", label: "All reports" }, { value: "complete", label: "Analyzed" }, { value: "not_analyzed", label: "Not analyzed" }]} />{hasFilters ? <button type="button" onClick={resetFilters} title="Clear filters" className="ml-2 rounded-[4px] border border-border bg-bg-secondary px-2 py-1 text-content-muted transition hover:border-teal/40 hover:bg-bg-elevated hover:text-content-primary">Clear filters</button> : null}<span className="ml-auto text-content-muted" title="Number of matching results">{filteredRecords.length} results</span></div> : null}

      <section className="flex flex-col gap-4 border-b border-border py-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-small"><span className="text-[10px] uppercase tracking-[0.14em] text-content-muted">Today</span><span className="font-medium text-content-primary">{analyzed.length} analyzed</span>{(Object.keys(counts) as Decision[]).map((decision) => <span key={decision} className={`flex items-center gap-1.5 ${decisions[decision].text}`}><span className={`h-1.5 w-1.5 rounded-full ${decisions[decision].marker}`} />{counts[decision]} {decisions[decision].label.toLowerCase()}</span>)}</div>
        <div className="flex min-w-[240px] items-center gap-3 text-small text-content-secondary"><span className="whitespace-nowrap">Attention load <strong className="font-medium text-content-primary">{attentionLoad}%</strong></span><div className="flex h-1.5 flex-1 overflow-hidden rounded-[4px] bg-bg-secondary">{(Object.keys(counts) as Decision[]).map((decision) => <span key={decision} className={decisions[decision].marker} style={{ width: `${analyzed.length ? (counts[decision] / analyzed.length) * 100 : 0}%` }} />)}</div></div>
      </section>

      <div className="grid gap-10 py-8 xl:grid-cols-[minmax(0,1fr)_280px]">
        <main>
          <div className="flex items-end justify-between border-b border-border pb-3"><div><p className="text-[10px] uppercase tracking-[0.14em] text-content-muted">Priority queue</p><h2 className="mt-1 text-h3 font-semibold text-content-primary">Needs your attention</h2></div><span className="text-small text-content-muted">{priority.length} promoted</span></div>
          {queue.length ? queue.map((record) => <PriorityRow key={`${record.pullRequest.repositoryFullName}-${record.pullRequest.number}`} record={record} />) : <div className="py-10"><h3 className="text-h4 font-medium text-content-primary">Nothing needs your attention</h3><p className="mt-2 text-small text-content-secondary">All analyzed changes currently fall below the review threshold.</p><p className="mt-3 text-small text-content-muted">{analyzed.length} PRs analyzed · 0 promoted</p></div>}

          <section className="mt-8 border-t border-border pt-5"><div className="flex items-baseline justify-between gap-4"><div><p className="text-[10px] uppercase tracking-[0.14em] text-content-muted">Low attention</p><h2 className="mt-1 text-h4 font-semibold text-content-primary">{counts.skim + counts.ignore} changes compressed</h2></div><span className="text-small text-content-muted">{counts.skim} skim · {counts.ignore} ignore</span></div><p className="mt-2 text-small text-content-secondary">Low-risk changes remain available without competing with review work.</p></section>
          <section className="mt-8 border-t border-border pt-5"><div className="flex items-baseline justify-between gap-4"><h2 className="text-h4 font-semibold text-content-primary">Recently analyzed</h2><span className="text-small text-content-muted">Latest activity</span></div><div className="mt-3 divide-y divide-border">{recent.map((record) => <Link key={`recent-${record.pullRequest.repositoryFullName}-${record.pullRequest.number}`} href={buildReportHref(record.pullRequest)} className="flex items-center justify-between gap-4 py-3 transition hover:bg-bg-elevated/50"><div className="min-w-0"><span className="text-xs text-content-muted">#{record.pullRequest.number}</span><span className="ml-3 text-small text-content-primary">{record.pullRequest.title}</span></div><span className={`shrink-0 text-xs ${decisions[record.decision].text}`}>{decisions[record.decision].label}</span></Link>)}</div></section>
        </main>
        <aside className="border-l border-border pl-5"><Rail title="Attention load"><p className="text-3xl font-semibold text-content-primary">{attentionLoad}%</p><p className="mt-2 text-small text-content-secondary">{priority.length} of {analyzed.length} analyzed PRs are worth reviewing.</p></Rail>{repositories.length ? <Rail title="Attention concentration"><div className="space-y-3">{repositories.map((repository) => <div key={repository.name}><div className="flex justify-between gap-3 text-small"><span className="truncate text-content-primary">{repository.name}</span><span className="text-content-muted">{repository.priority} PRs</span></div><div className="mt-1.5 h-px bg-bg-secondary"><div className="h-px bg-teal" style={{ width: `${Math.round((repository.priority / repository.total) * 100)}%` }} /></div></div>)}</div></Rail> : null}{signals.length ? <Rail title="Signals"><div className="space-y-2">{signals.map(([signal, count]) => <div key={signal} className="flex justify-between gap-3 text-small"><span className="capitalize text-content-secondary">{signal.replace(/_/g, " ")}</span><span className="text-content-muted">{count}</span></div>)}</div></Rail> : null}</aside>
      </div>
    </div>
  );
}

function PriorityRow({ record }: { record: ReportRecord }) {
  const decision = decisions[record.decision];
  return <Link href={buildReportHref(record.pullRequest)} className="group grid gap-3 border-b border-border py-5 transition hover:bg-bg-elevated/40 sm:grid-cols-[132px_minmax(0,1fr)_72px] sm:gap-5"><div><span className={`flex items-center gap-2 text-xs font-medium uppercase tracking-[0.1em] ${decision.text}`}><span className={`h-1.5 w-1.5 rounded-[4px] ${decision.marker}`} />{decision.label}</span><p className="mt-2 text-xs text-content-muted">{record.pullRequest.repositoryFullName} / #{record.pullRequest.number}</p></div><div className="min-w-0"><h3 className="text-body font-medium text-content-primary">{record.pullRequest.title}</h3>{record.summary ? <p className="mt-2 line-clamp-2 text-small text-content-secondary"><span className="text-content-muted">Why: </span>{record.summary}</p> : null}<div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] uppercase tracking-[0.08em] text-content-muted">{record.categories.slice(0, 3).map((category) => <span key={category}>{category.replace(/_/g, " ")}</span>)}<span>{relativeTime(record.pullRequest.updatedAt)}</span></div></div><div className="flex items-start justify-between sm:flex-col sm:items-end"><span className="text-2xl font-medium text-content-primary">{record.findings}</span><span className="text-xs text-content-muted">findings <ArrowUpRight className="ml-1 inline opacity-0 transition group-hover:opacity-100" size={13} /></span></div></Link>;
}

function Rail({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="border-b border-border py-5 first:pt-0"><p className="mb-3 text-[10px] uppercase tracking-[0.14em] text-content-muted">{title}</p>{children}</section>;
}