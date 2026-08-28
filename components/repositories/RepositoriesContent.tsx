"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, GitPullRequest, Search } from "lucide-react";
import AppShell from "@/components/layout/AppShell";
import { buildReportHref } from "@/lib/github/report-href";
import type { AuthenticatedGitHubData } from "@/lib/github/catalog";

export type RepositoryUser = {
  displayName: string;
  username?: string | null;
  email?: string | null;
  avatarUrl?: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { timeZone: "UTC" });
}

export default function RepositoriesContent({ user, data }: { user: RepositoryUser; data: AuthenticatedGitHubData }) {
  const [query, setQuery] = useState("");
  const [selectedRepository, setSelectedRepository] = useState<AuthenticatedGitHubData["repositories"][number] | null>(null);
  const filteredRepositories = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return data.repositories.filter((repository) =>
      `${repository.fullName} ${repository.description ?? ""}`.toLowerCase().includes(normalizedQuery),
    );
  }, [data.repositories, query]);

  return (
    <AppShell user={user}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <h1 className="text-h2 font-semibold text-content-primary">Your GitHub repositories.</h1>
              <p className="mt-3 text-body text-content-muted">Repository metadata and pull requests below come directly from your authenticated GitHub account.</p>
            </div>
            <div className="rounded-[4px] border border-border bg-bg-secondary px-4 py-3 text-small text-content-muted">
              <p className="font-semibold text-content-primary">{data.repositories.length} repositories</p>
              <p className="mt-1">Updated from GitHub</p>
            </div>
          </div>
          <label className="mt-6 flex min-w-[280px] items-center gap-2 rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-small text-content-muted">
            <Search size={16} strokeWidth={2} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search repositories" className="w-full border-0 bg-transparent text-small text-content-primary outline-none placeholder:text-content-muted" />
          </label>
        </section>

        {!data.github.available ? (
          <p className="rounded-[4px] border border-border bg-bg-elevated p-6 text-small text-content-muted">{data.github.reason === "github_error" ? "GitHub data could not be loaded right now." : "Connect GitHub to see your repositories."}</p>
        ) : filteredRepositories.length === 0 ? (
          <p className="rounded-[4px] border border-border bg-bg-elevated p-6 text-small text-content-muted">{query ? "No repositories match your search." : "No repositories found in your GitHub account."}</p>
        ) : (
          <div className="grid gap-4">
            {filteredRepositories.map((repository) => {
              const openPullRequests = data.pullRequests.filter((pullRequest) => pullRequest.repositoryFullName === repository.fullName && pullRequest.state === "open").length;
              return (
                <button key={repository.id} type="button" onClick={() => setSelectedRepository(repository)} className="group rounded-[4px] border border-border bg-bg-elevated p-6 text-left shadow-card transition-colors duration-200 hover:border-teal/30">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{repository.owner}</p>
                      <h2 className="mt-2 text-card-title font-semibold text-content-primary">{repository.name}</h2>
                      <p className="mt-2 max-w-2xl text-small text-content-muted">{repository.description || "No description provided by GitHub."}</p>
                    </div>
                    <ArrowUpRight size={18} className="text-content-muted" aria-label="Open repository details" />
                  </div>
                  <div className="mt-6 flex flex-wrap items-center gap-4 border-t border-border pt-4 text-small text-content-muted">
                    <span className="flex items-center gap-1.5"><GitPullRequest size={16} />{openPullRequests} open PRs</span>
                    <span>{repository.isPrivate ? "Private" : "Public"}</span>
                    <span>Updated {formatDate(repository.updatedAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selectedRepository ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <button type="button" aria-label="Close repository details" className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedRepository(null)} />
          <aside className="relative flex h-full w-full max-w-xl flex-col border-l border-border bg-bg-primary p-6 shadow-[0_16px_80px_rgba(0,0,0,0.35)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{selectedRepository.owner}</p>
                <h2 className="mt-2 text-h3 font-semibold text-content-primary">{selectedRepository.name}</h2>
                <p className="mt-2 text-small text-content-muted">{selectedRepository.description || "No description provided by GitHub."}</p>
              </div>
              <button type="button" onClick={() => setSelectedRepository(null)} className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">Close</button>
            </div>
            <a href={selectedRepository.url} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 text-small text-teal hover:underline">Open on GitHub <ArrowUpRight size={15} /></a>
            <div className="mt-8">
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Pull requests</p>
              <div className="mt-3 space-y-3">
                {data.pullRequests.filter((pullRequest) => pullRequest.repositoryFullName === selectedRepository.fullName).length === 0 ? (
                  <p className="rounded-[4px] border border-border bg-bg-secondary p-4 text-small text-content-muted">No pull requests found.</p>
                ) : data.pullRequests.filter((pullRequest) => pullRequest.repositoryFullName === selectedRepository.fullName).map((pullRequest) => (
                  <a key={pullRequest.id} href={buildReportHref(pullRequest)} className="block rounded-[4px] border border-border bg-bg-secondary p-4 hover:border-teal/30">
                    <div className="flex items-center justify-between gap-3"><p className="text-small font-medium text-content-primary">#{pullRequest.number} {pullRequest.title}</p><ArrowUpRight size={15} className="shrink-0 text-content-muted" /></div>
                    <p className="mt-2 text-small text-content-muted">{pullRequest.state} by {pullRequest.author ?? "Unknown author"} · Updated {formatDate(pullRequest.updatedAt)}</p>
                  </a>
                ))}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </AppShell>
  );
}