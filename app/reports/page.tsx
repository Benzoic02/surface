import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { buildReportHref } from "@/lib/github/report-href";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";

function formatDate(value: string) {
  return new Date(value).toLocaleString();
}

function getStatusTone(status: "not_analyzed" | "analyzing" | "complete" | "failed" | "incomplete") {
  switch (status) {
    case "complete":
      return "border-teal/25 bg-teal/10 text-teal";
    case "analyzing":
      return "border-border bg-bg-secondary text-content-primary";
    case "failed":
      return "border-red-500/25 bg-red-500/10 text-red-300";
    case "incomplete":
      return "border-amber-500/25 bg-amber-500/10 text-amber-300";
    default:
      return "border-border bg-bg-secondary text-content-muted";
  }
}

function getStatusLabel(status: "not_analyzed" | "analyzing" | "complete" | "failed" | "incomplete") {
  switch (status) {
    case "complete":
      return "Analysis complete";
    case "analyzing":
      return "Analyzing";
    case "failed":
      return "Analysis failed";
    case "incomplete":
      return "Incomplete context";
    default:
      return "Not analyzed";
  }
}

export default async function ReportsPage() {
  const { user } = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const result = await getAuthenticatedGitHubData();
  const pullRequests = result.ok ? result.data.pullRequests : [];

  const records = await Promise.all(
    pullRequests.map(async (pullRequest) => {
      const analysis = await getLatestAnalysisForPullRequest({
        userId: user.id,
        repositoryFullName: pullRequest.repositoryFullName,
        pullRequestNumber: pullRequest.number,
      });

      if (!analysis) {
        return {
          pullRequest,
          status: "not_analyzed" as const,
          findings: 0,
          severityBreakdown: {} as Record<string, number>,
          summary: null,
        };
      }

      const severityBreakdown = analysis.findings.reduce<Record<string, number>>((acc, finding) => {
        acc[finding.severity] = (acc[finding.severity] ?? 0) + 1;
        return acc;
      }, {});

      return {
        pullRequest,
        status: "complete" as const,
        findings: analysis.findings.length,
        severityBreakdown,
        summary: analysis.summary,
      };
    }),
  );

  const analyzedCount = records.filter(({ status }) => status === "complete").length;
  const needsAttention = records.filter(({ findings }) => findings > 0).length;
  const pendingCount = records.filter(({ status }) => status === "not_analyzed").length;

  return (
    <AppShell user={{ displayName: user.displayName, username: user.username, email: user.email, avatarUrl: user.avatarUrl }}>
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card sm:p-8">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Reports</p>
              <h1 className="mt-3 text-h2 font-semibold text-content-primary">Review your pull requests through Surface.</h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">All repositories</button>
              <button type="button" className="rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-muted">All statuses</button>
            </div>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total PRs" value={String(records.length)} />
            <StatCard label="Needs attention" value={String(needsAttention)} />
            <StatCard label="Analyzed" value={String(analyzedCount)} />
            <StatCard label="Pending" value={String(pendingCount)} />
          </div>
        </section>

        {!result.ok || !result.data.github.available ? (
          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
            <h2 className="text-h3 font-semibold text-content-primary">Unable to load reports</h2>
            <p className="mt-3 text-body text-content-secondary">
              {result.ok && result.data.github.reason === "github_error"
                ? "We couldn’t retrieve your GitHub pull requests right now."
                : "GitHub is not available for this account right now."}
            </p>
          </section>
        ) : records.length === 0 ? (
          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
            <h2 className="text-h3 font-semibold text-content-primary">No pull requests</h2>
            <p className="mt-3 text-body text-content-secondary">There are no pull requests available from your connected GitHub repositories.</p>
            <Link href="/repositories" className="mt-5 inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary">
              View repositories
            </Link>
          </section>
        ) : (
          <div className="space-y-3">
            {records.map(({ pullRequest, status, findings, severityBreakdown, summary }) => (
              <article key={`${pullRequest.repositoryFullName}-${pullRequest.number}`} className="rounded-[4px] border border-border bg-bg-elevated p-5 shadow-card">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-3 text-caption uppercase tracking-[0.18em] text-content-muted">
                      <span>PR #{pullRequest.number}</span>
                      <span>{pullRequest.repositoryFullName}</span>
                      <span>{pullRequest.state}</span>
                    </div>
                    <h3 className="mt-3 text-xl font-semibold text-content-primary">{pullRequest.title}</h3>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-small text-content-muted">
                      <span>by {pullRequest.author ?? "Unknown author"}</span>
                      <span>·</span>
                      <span>Updated {formatDate(pullRequest.updatedAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-col items-start gap-3 lg:items-end">
                    <span className={`rounded-[4px] border px-2.5 py-1.5 text-small ${getStatusTone(status)}`}>{getStatusLabel(status)}</span>
                    {status === "complete" ? (
                      <div className="text-right text-small text-content-muted">
                        <p>{findings === 0 ? "No issues requiring attention" : `${findings} findings`}</p>
                        {Object.keys(severityBreakdown).length > 0 ? (
                          <p className="mt-1 text-xs">{Object.entries(severityBreakdown).map(([severity, count]) => `${severity}: ${count}`).join(" · ")}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </div>

                {status === "complete" ? (
                  <div className="mt-4 rounded-[4px] border border-border bg-bg-secondary p-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-small text-content-primary">{findings === 0 ? "No issues requiring attention" : `${findings} findings surfaced for review`}</p>
                      {summary ? <p className="text-small text-content-muted">{summary}</p> : null}
                    </div>
                  </div>
                ) : null}

                <div className="mt-4 flex justify-end">
                  <Link href={buildReportHref(pullRequest)} className="inline-flex items-center gap-2 rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small text-content-primary hover:bg-bg-hover">
                    View report <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
      <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{label}</p>
      <p className="mt-2 text-h3 font-semibold text-content-primary">{value}</p>
    </div>
  );
}
