"use client";

import type { ComponentType } from "react";
import { useState } from "react";
import Link from "next/link";
import AppShell from "@/components/layout/AppShell";
import TimeAwareGreeting from "@/components/dashboard/TimeAwareGreeting";
import RepositoryCard from "@/components/ui/RepositoryCard";
import type { AuthenticatedUser } from "@/lib/auth/get-current-user";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { AuthenticatedGitHubData } from "@/lib/github/catalog";
import { buildReportHref } from "@/lib/github/report-href";
import { ChevronLeft, ChevronRight, ExternalLink, GitPullRequest } from "lucide-react";

function getMetadataValue(metadata: Record<string, unknown> | null | undefined, keys: string[]) {
  if (!metadata) {
    return null;
  }

  for (const key of keys) {
    const value = metadata[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value;
    }
  }

  return null;
}

function getDisplayName(user: AuthenticatedUser) {
  const metadata = user.userMetadata ?? {};
  const displayName =
    user.displayName ??
    getMetadataValue(metadata, ["full_name", "name", "user_name", "preferred_username"]) ??
    (user.email ? user.email.split("@")[0] : "Surface user");

  return displayName;
}

function getAvatarUrl(user: AuthenticatedUser) {
  const metadata = user.userMetadata ?? {};
  return getMetadataValue(metadata, ["avatar_url", "picture"]) ?? user.avatarUrl ?? null;
}

const ReviewTimeSavedIcon = ({ className = "" }: { className?: string }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
  >
    <path
      d="M23 12C23 12.3545 22.9832 12.7051 22.9504 13.051C22.3838 12.4841 21.7204 12.014 20.9871 11.6675C20.8122 6.85477 16.8555 3.00683 12 3.00683C7.03321 3.00683 3.00683 7.03321 3.00683 12C3.00683 16.8555 6.85477 20.8122 11.6675 20.9871C12.014 21.7204 12.4841 22.3838 13.051 22.9504C12.7051 22.9832 12.3545 23 12 23C5.92487 23 1 18.0751 1 12C1 5.92487 5.92487 1 12 1C18.0751 1 23 5.92487 23 12Z"
      fill="currentColor"
    />
    <path
      d="M13 11.8812L13.8426 12.3677C13.2847 12.7802 12.7902 13.2737 12.3766 13.8307L11.5174 13.3346C11.3437 13.2343 11.2115 13.0898 11.1267 12.9235C11 12.7274 11 12.4667 11 12.4667V6C11 5.44771 11.4477 5 12 5C12.5523 5 13 5.44772 13 6V11.8812Z"
      fill="currentColor"
    />
    <path
      d="M18 15C17.4477 15 17 15.4477 17 16V17H16C15.4477 17 15 17.4477 15 18C15 18.5523 15.4477 19 16 19H17V20C17 20.5523 17.4477 21 18 21C18.5523 21 19 20.5523 19 20V19H20C20.5523 19 21 18.5523 21 18C21 17.4477 20.5523 17 20 17H19V16C19 15.4477 18.5523 15 18 15Z"
      fill="currentColor"
    />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M18 24C21.3137 24 24 21.3137 24 18C24 14.6863 21.3137 12 18 12C14.6863 12 12 14.6863 12 18C12 21.3137 14.6863 24 18 24ZM18 22.0181C15.7809 22.0181 13.9819 20.2191 13.9819 18C13.9819 15.7809 15.7809 13.9819 18 13.9819C20.2191 13.9819 22.0181 15.7809 22.0181 18C22.0181 20.2191 20.2191 22.0181 18 22.0181Z"
      fill="currentColor"
    />
  </svg>
);

const HighRiskPrsIcon = ({ className = "" }: { className?: string }) => (
  <svg
    viewBox="0 0 612 612"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    fill="currentColor"
  >
    <g>
      <g>
        <path d="M122.855,335.491c3.514,11.463,7.147,23.318,8.96,35.258c0.741,4.866,3.647,40.261,5.218,59.707c0.602,7.451,6.252,13.508,13.643,14.626l25.821,3.904c3.723,0.563,6.692,3.402,7.417,7.097l3.402,17.401c1.479,7.563,8.108,13.018,15.814,13.014l200.241-0.119c7.572-0.005,14.118-5.283,15.726-12.682l3.896-17.915c0.86-3.536,3.782-6.193,7.383-6.717l31.437-4.566c7.554-1.097,13.3-7.344,13.759-14.964c1.206-20.008,3.457-56.434,4.155-61.425c1.653-11.784,5.131-23.432,8.49-34.764c4.709-15.857,9.578-32.225,9.578-49.248c0.006-108.709-86.402-197.132-192.608-197.132s-192.613,88.471-192.613,197.204C112.575,301.952,117.801,319.004,122.855,335.491z M330.285,325.459c1.221-30.877,28.91-38.641,59.787-37.421c30.877,1.221,53.249,10.965,52.028,41.842c-1.221,30.877-27.241,54.918-58.118,53.697C353.105,382.356,329.064,356.336,330.285,325.459z M312.119,386.048l20.042,29.679c1.778,2.632,2.021,6.011,0.639,8.871l-2.875,5.951c-1.489,3.081-4.609,5.038-8.03,5.038h-17.167h-17.167c-3.422,0-6.542-1.958-8.03-5.038l-2.875-5.951c-1.382-2.86-1.138-6.238,0.639-8.871l20.042-29.679C300.873,380.811,308.583,380.811,312.119,386.048z M220.299,288.039c30.877-1.221,58.566,6.543,59.787,37.421c1.221,30.877-22.82,56.897-53.697,58.118c-30.877,1.221-56.897-22.82-58.118-53.697C167.05,299.003,189.422,289.259,220.299,288.039z" />
        <path d="M556.35,58.611c2.402-14.75-2.089-30.405-13.499-41.757c-18.326-18.234-48.224-18.566-66.929-0.721c-19.558,18.659-19.834,49.646-0.828,68.652l-17.47,17.47c-6.98,6.981-6.98,18.299,0,25.28l29.802,29.802c6.98,6.981,18.299,6.981,25.279,0l17.47-17.47c19.007,19.007,49.994,18.73,68.652-0.828c17.845-18.705,17.512-48.604-0.722-66.929C586.754,60.7,571.1,56.209,556.35,58.611z" />
        <path d="M81.824,139.866l17.47,17.47c6.981,6.981,18.299,6.981,25.279,0l29.802-29.802c6.981-6.981,6.981-18.299,0-25.28l-17.47-17.47c19.007-19.006,18.73-49.993-0.828-68.652C117.372-1.712,87.474-1.38,69.148,16.854C57.739,28.206,53.248,43.861,55.65,58.611C40.9,56.209,25.246,60.7,13.893,72.109c-18.234,18.325-18.567,48.224-0.722,66.929C31.83,158.596,62.817,158.872,81.824,139.866z" />
        <path d="M598.829,472.962c-18.659-19.559-49.646-19.834-68.652-0.828l-17.47-17.47c-6.981-6.981-18.299-6.981-25.279,0l-29.802,29.802c-6.98,6.981-6.98,18.299,0,25.28l17.47,17.47c-19.007,19.007-18.73,49.994,0.828,68.652c18.705,17.845,48.604,17.513,66.929-0.721c11.41-11.352,15.901-27.007,13.499-41.757c14.75,2.402,30.404-2.089,41.756-13.499C616.341,521.565,616.673,491.667,598.829,472.962z" />
        <path d="M55.65,553.389c-2.402,14.75,2.089,30.405,13.499,41.757c18.326,18.234,48.224,18.566,66.929,0.721c19.558-18.659,19.834-49.646,0.828-68.652l17.47-17.47c6.981-6.98,6.981-18.299,0-25.28l-29.802-29.802c-6.981-6.981-18.299-6.981-25.279,0l-17.47,17.47c-19.007-19.007-49.994-18.731-68.652,0.828c-17.845,18.705-17.513,48.603,0.721,66.929C25.246,551.3,40.9,555.791,55.65,553.389z" />
      </g>
    </g>
  </svg>
);

const AssetIcon = ({ src, className = "" }: { src: string; className?: string }) => (
  <img src={src} alt="" aria-hidden="true" className={className} />
);

function StatCard({ icon: Icon, label, value, detail, tone = "teal" }: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  detail?: string;
  tone?: "teal" | "danger";
}) {
  const accent = tone === "danger" ? "text-[#FF4D83]" : "text-teal";

  return (
    <div className="relative flex min-h-[148px] flex-col rounded-[4px] border border-border bg-bg-elevated p-5 shadow-card">
      <div className="absolute right-5 top-5 flex h-12 w-12 items-center justify-center">
        <Icon className={`h-7 w-7 ${accent}`} />
      </div>
      <p className="pr-14 text-small font-medium text-content-secondary">{label}</p>
      <p className="mt-4 text-[2rem] font-semibold leading-none text-content-primary">{value}</p>
      {detail ? <p className="mt-auto pt-4 text-small text-content-muted">{detail}</p> : null}
    </div>
  );
}

function AttentionRowCard({ item }: { item: AuthenticatedGitHubData["pullRequests"][number] }) {
  return (
    <article className="overflow-hidden rounded-[4px] border border-border bg-bg-secondary p-5 shadow-card">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-caption uppercase tracking-[0.18em] text-content-muted">
            <span>PR #{item.number}</span>
            <span>{item.repositoryFullName}</span>
            <span>{item.state}</span>
          </div>
          <h3 className="mt-4 text-xl font-semibold text-content-primary">{item.title}</h3>
          <p className="mt-3 text-small text-content-secondary">by {item.author ?? "Unknown author"}</p>
        </div>

        <div className="flex flex-col items-start gap-3 sm:items-end">
          <span className="rounded-[4px] border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-small text-amber-400">
            Not analyzed
          </span>
          <div className="text-right text-xs text-content-muted">
            <p>Updated {new Date(item.updatedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</p>
            <a href={buildReportHref(item)} className="mt-2 inline-flex items-center gap-1 text-teal hover:underline">
              Open report <ExternalLink size={13} />
            </a>
          </div>
        </div>
      </div>
    </article>
  );
}

function buildWhyTheseNarrative(
  item: AuthenticatedGitHubData["pullRequests"][number] | undefined,
  analysis: SurfaceAnalysisResult | null | undefined,
) {
  if (analysis && analysis.findings.length > 0) {
    const topDrivers = [...analysis.findings]
      .sort((left, right) => Number(right.confidence ?? 0) - Number(left.confidence ?? 0))
      .slice(0, 3)
      .map((finding) => `${finding.filePath} — ${finding.title}`);

    return topDrivers.length > 0
      ? `Top drivers: ${topDrivers.join(" · ")}`
      : "Surface has detected review-worthy changes in this pull request.";
  }

  if (!item) {
    return "No Surface assessment has been generated for this pull request yet.";
  }

  return `No findings are present in the current Surface analysis for ${item.repositoryFullName}#${item.number}.`;
}

function AttentionPriorityColumn({
  title,
  count,
  accent,
  items,
}: {
  title: string;
  count: number;
  accent: "critical" | "warning" | "muted";
  items: Array<{ label: string; path: string; href: string; tone: "critical" | "warning" | "muted" }>;
}) {
  const accentStyles = {
    critical: {
      title: "text-[#FF5F8F]",
      badge: "bg-[#FF0066]/15 text-[#FF8BB0] border border-[#FF0066]/25",
      dot: "bg-[#FF5F8F]",
    },
    warning: {
      title: "text-[#F5B942]",
      badge: "bg-[#F5B942]/10 text-[#F5D38D] border border-[#F5B942]/20",
      dot: "bg-[#F5B942]",
    },
    muted: {
      title: "text-[#D0FFF6]",
      badge: "bg-[#42F5C8]/10 text-[#D0FFF6] border border-[#42F5C8]/20",
      dot: "bg-[#42F5C8]",
    },
  } as const;

  return (
    <div className="flex min-h-[260px] flex-col border border-border bg-[#111111]/40 p-0">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <h3 className={`text-[1.1rem] font-semibold ${accentStyles[accent].title}`}>{title}</h3>
          <span className={`inline-flex min-w-[1.7rem] items-center justify-center rounded-[6px] px-2 py-1 text-[0.72rem] font-medium ${accentStyles[accent].badge}`}>
            {count}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-5 py-4">
        {items.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-[10px] border border-dashed border-border bg-transparent px-4 py-6 text-small text-content-muted">
            Nothing here yet
          </div>
        ) : (
          items.map((item, index) => (
            <Link href={item.href} key={`${item.label}-${index}`} className="flex items-start gap-2 rounded-[8px] p-2 transition-colors duration-150 hover:bg-[#202020]">
              <span className={`mt-1.5 h-2 w-2 rounded-full ${accentStyles[item.tone].dot}`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-[0.95rem] font-medium text-content-primary">{item.label}</span>
                  {item.tone === "critical" ? (
                    <span className="rounded-[4px] bg-[#FF0066]/15 px-1.5 py-0.5 text-[0.65rem] font-medium uppercase tracking-[0.08em] text-[#FF8BB0]">
                      risk
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 truncate text-[0.75rem] text-content-muted">{item.path}</p>
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}

export default function DashboardContent({
  user,
  data,
  availableRepositories = data.repositories,
  selectedRepository = null,
  analyses = {},
  lifecycles = {},
}: {
  user: AuthenticatedUser;
  data: AuthenticatedGitHubData;
  availableRepositories?: AuthenticatedGitHubData["repositories"];
  selectedRepository?: AuthenticatedGitHubData["repositories"][number] | null;
  analyses?: Record<string, SurfaceAnalysisResult | null>;
  lifecycles?: Record<string, string>;
}) {
  const [repositoryPage, setRepositoryPage] = useState(1);
  const displayName = getDisplayName(user);
  const avatarUrl = getAvatarUrl(user);
  const username =
    getMetadataValue(user.userMetadata ?? {}, ["user_name", "login", "preferred_username", "username"]) ??
    user.username ??
    (user.email ? user.email.split("@")[0] : null);
  const repositoriesPerPage = 6;
  const repositoryPageCount = Math.ceil(data.repositories.length / repositoriesPerPage);
  const visibleRepositories = data.repositories.slice(
    (repositoryPage - 1) * repositoriesPerPage,
    repositoryPage * repositoriesPerPage,
  );

  const analyzedEntries = data.pullRequests
    .map((item) => {
      const key = `${item.repositoryFullName}#${item.number}`;
      const analysis = analyses[key] ?? null;
      const lifecycleStatus = lifecycles[key] ?? (analysis ? "completed" : "not_analyzed");
      return { item, analysis, lifecycleStatus };
    })
    .filter(({ analysis, lifecycleStatus }) => analysis !== null || lifecycleStatus === "queued" || lifecycleStatus === "running" || lifecycleStatus === "failed" || lifecycleStatus === "stale")
    .sort((a, b) => {
      const leftTime = a.analysis?.analyzedAt ? new Date(a.analysis.analyzedAt).getTime() : 0;
      const rightTime = b.analysis?.analyzedAt ? new Date(b.analysis.analyzedAt).getTime() : 0;
      return rightTime - leftTime;
    });

  const latestAnalyzed = analyzedEntries.find(({ item }) => item.state === "open") ?? analyzedEntries[0] ?? null;
  const needsAttention = analyzedEntries.filter(({ analysis }) => (analysis?.findings ?? []).some((finding) => finding.severity === "critical" || finding.severity === "high")).length;
  const analyzedPullRequests = data.pullRequests.filter((item) => analyses[`${item.repositoryFullName}#${item.number}`] !== null && analyses[`${item.repositoryFullName}#${item.number}`] !== undefined);
  const highRiskPullRequests = analyzedPullRequests.filter((item) => {
    const analysis = analyses[`${item.repositoryFullName}#${item.number}`];
    return analysis?.findings.some((finding) => finding.severity === "critical" || finding.severity === "high");
  }).length;
  const dashboardMetrics = analyzedPullRequests.reduce(
    (totals, item) => {
      const metrics = analyses[`${item.repositoryFullName}#${item.number}`]?.metrics;
      return {
        totalChangedLines: totals.totalChangedLines + (metrics?.totalChangedLines ?? 0),
        linesToReview: totals.linesToReview + (metrics?.linesToReview ?? 0),
        estimatedReviewTimeSavedMinutes: totals.estimatedReviewTimeSavedMinutes + (metrics?.estimatedReviewTimeSavedMinutes ?? 0),
      };
    },
    { totalChangedLines: 0, linesToReview: 0, estimatedReviewTimeSavedMinutes: 0 },
  );
  const savedHours = (dashboardMetrics.estimatedReviewTimeSavedMinutes / 60).toFixed(1);

  const attentionItems = data.pullRequests.map((item) => {
    const key = `${item.repositoryFullName}#${item.number}`;
    const analysis = analyses[key] ?? null;
    const findings = analysis?.findings ?? [];

    let tone: "critical" | "warning" | "muted" = "muted";
    if (findings.some((finding) => finding.severity === "critical" || finding.severity === "high")) {
      tone = "critical";
    } else if (findings.length > 0) {
      tone = "warning";
    }

    return {
      label: item.title.length > 36 ? `${item.title.slice(0, 33)}...` : item.title,
      path: item.repositoryFullName,
      tone,
      item,
      analysis,
    };
  });

  const attentionColumns = [
    {
      title: "Review First",
      count: attentionItems.filter((item) => item.tone === "critical").length,
      accent: "critical" as const,
      items: attentionItems.filter((item) => item.tone === "critical").map((entry) => ({
        label: entry.label,
        path: entry.path,
        href: buildReportHref(entry.item),
        tone: entry.tone,
      })),
    },
    {
      title: "Skim",
      count: attentionItems.filter((item) => item.tone === "warning").length,
      accent: "warning" as const,
      items: attentionItems.filter((item) => item.tone === "warning").map((entry) => ({
        label: entry.label,
        path: entry.path,
        href: buildReportHref(entry.item),
        tone: entry.tone,
      })),
    },
    {
      title: "Ignore",
      count: attentionItems.filter((item) => item.tone === "muted").length,
      accent: "muted" as const,
      items: attentionItems.filter((item) => item.tone === "muted").slice(0, 8).map((entry) => ({
        label: entry.label,
        path: entry.path,
        href: buildReportHref(entry.item),
        tone: entry.tone,
      })),
    },
  ];

  const whyTheseNarrative = buildWhyTheseNarrative(latestAnalyzed?.item, latestAnalyzed?.analysis ?? null);

  return (
    <AppShell
      user={
        avatarUrl
          ? { displayName, username, email: user.email ?? null, avatarUrl }
          : { displayName, username, email: user.email ?? null, avatarUrl: null }
      }
      repositories={availableRepositories}
      selectedRepository={selectedRepository}
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-[6px] py-[14px] sm:px-[14px] lg:px-[22px]">
        <div className="space-y-2">
          <h1 className="flex items-center gap-2 text-h2 font-semibold text-content-primary">
            <TimeAwareGreeting name={displayName} />
          </h1>
          <p className="text-body text-content-muted">
            {data.github.available
              ? selectedRepository
                ? `${data.pullRequests.length} pull requests in ${selectedRepository.name} from GitHub.`
                : `${data.pullRequests.length} pull requests across ${data.repositories.length} repositories from GitHub.`
              : data.github.reason === "github_error"
                ? "GitHub data could not be loaded right now."
                : "Connect GitHub to see your repositories and pull requests."}
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={({ className }) => <AssetIcon src="/repo-git-svgrepo-com.svg" className={className} />}
            label="PRs Analyzed"
            value={`${analyzedPullRequests.length}`}
            detail={analyzedPullRequests.length > 0 ? `${data.pullRequests.length} visible pull requests` : "No Surface analysis has run yet."}
          />
          <StatCard
            icon={HighRiskPrsIcon}
            label="High Risk PRs"
            value={`${highRiskPullRequests}`}
            detail={highRiskPullRequests > 0 ? `${needsAttention} PRs need human attention` : "No high-risk findings recorded."}
            tone="danger"
          />
          <StatCard
            icon={ReviewTimeSavedIcon}
            label="Review Time Saved"
            value={`${savedHours} hrs`}
            detail="Estimated from compressed change lines"
          />
          <StatCard
            icon={({ className }) => <AssetIcon src="/indent-svgrepo-com.svg" className={className} />}
            label="Lines to Review"
            value={`${dashboardMetrics.linesToReview}`}
            detail={`out of ${dashboardMetrics.totalChangedLines} changed`}
          />
        </div>

        <section className="overflow-hidden rounded-[4px] border border-[#2B2B2B] bg-[#181818] shadow-[0_4px_16px_rgba(0,0,0,0.15)]">
          {latestAnalyzed ? (
            <>
              <div className="flex flex-col gap-4 border-b border-[#2B2B2B] px-5 py-4 md:flex-row md:items-center md:justify-between">
                <div className="flex items-center gap-3">
                  <p className="text-[0.9rem] font-medium text-[#E4E4E4]">Latest PR Surface Report</p>
                  <span className="inline-flex items-center gap-2 rounded-[4px] border border-[#42F5C8]/20 bg-[#42F5C8]/10 px-2 py-1 text-[0.68rem] text-[#42F5C8]">
                    <span className="h-2 w-2 rounded-full bg-[#42F5C8]" />
                    {latestAnalyzed.analysis
                      ? new Date(latestAnalyzed.analysis.analyzedAt).toLocaleString()
                      : latestAnalyzed.lifecycleStatus === "failed"
                        ? "Analysis failed"
                        : "Analyzing"}
                  </span>
                </div>
                <Link href={buildReportHref(latestAnalyzed.item)} className="inline-flex items-center gap-2 rounded-[4px] border border-[#2B2B2B] bg-[#111111] px-3 py-2 text-small font-medium text-[#E4E4E4] transition-colors duration-150 hover:border-[#42F5C8]/30 hover:text-[#FFFFFF]">
                  <img src="/github.svg" alt="GitHub" aria-hidden="true" className="h-4 w-4 invert" />
                  View on GitHub
                </Link>
              </div>

              <div className="border-b border-[#2B2B2B] px-5 py-4">
                <div className="flex flex-wrap items-center gap-3 text-small text-content-muted">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[#FF0066]/20 bg-[#FF0066]/10 text-[#FF8BB0]">
                    <GitPullRequest size={15} />
                  </span>
                  <span className="font-mono text-[0.82rem] text-content-secondary">{latestAnalyzed.item.repositoryFullName}</span>
                  <span className="font-mono text-[0.8rem] text-content-muted">#{latestAnalyzed.item.number}</span>
                  <span className="text-content-secondary">{latestAnalyzed.item.title}</span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-[0.82rem] text-content-muted">
                  {latestAnalyzed.analysis ? <span>{latestAnalyzed.analysis.findings.length} findings surfaced</span> : null}
                  <span className="text-content-muted">opened by {latestAnalyzed.item.author ?? "Unknown author"}</span>
                  <span className="text-[#42F5C8]">
                    {latestAnalyzed.analysis?.summary ?? (latestAnalyzed.lifecycleStatus === "failed" ? "Surface could not complete this analysis." : "Checking changes and determining what needs your attention...")}
                  </span>
                </div>

                {latestAnalyzed.analysis && latestAnalyzed.analysis.findings.length > 0 ? (
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {latestAnalyzed.analysis!.findings.slice(0, 4).map((finding, index) => (
                      <div key={`${finding.filePath}-${index}`} className="rounded-[4px] border border-[#2B2B2B] bg-[#111111] px-3 py-2">
                        <p className="truncate text-small font-medium text-content-primary">{finding.title}</p>
                        <p className="mt-1 truncate text-[0.72rem] text-content-muted">{finding.filePath}</p>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div className="px-5 py-12 text-center text-small text-content-muted">
              {data.github.reason === "github_error"
                ? "GitHub data could not be loaded."
                : "No pull requests have been analyzed by Surface yet."}
            </div>
          )}

          {data.pullRequests.length === 0 ? (
            <div className="px-5 py-12 text-center text-small text-content-muted">
              {data.github.reason === "github_error" ? "GitHub data could not be loaded." : "No pull requests found."}
            </div>
          ) : (
            <div className="grid gap-0 border-b border-[#2B2B2B] md:grid-cols-3">
              {attentionColumns.map((column) => (
                <AttentionPriorityColumn
                  key={column.title}
                  title={column.title}
                  count={column.count}
                  accent={column.accent}
                  items={column.items}
                />
              ))}
            </div>
          )}

          <div className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3 text-content-secondary">
              <img src="/bulb-svgrepo-com.svg" alt="Insight" className="h-6 w-6 shrink-0" />
              <div>
                <p className="text-small font-semibold text-[#E4E4E4]">Why these?</p>
                <p className="text-small text-content-muted">{whyTheseNarrative}</p>
              </div>
            </div>

            <Link href={latestAnalyzed ? buildReportHref(latestAnalyzed.item) : "/reports"} className="inline-flex items-center gap-2 text-small font-semibold text-[#42F5C8] transition-colors duration-150 hover:text-[#D0FFF6]">
              {latestAnalyzed ? "View full report" : "Open reports"}
              <ChevronRight size={16} />
            </Link>
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-card-title font-semibold text-content-primary">Repositories</h2>
              <p className="text-small text-content-muted">Connect a repository to start analyzing or review your current repo health.</p>
            </div>
            <Link href="/repositories" className="inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-caption text-content-muted transition-colors duration-150 hover:bg-bg-hover">
              View all repositories
            </Link>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.repositories.length === 0 ? (
              <p className="rounded-[4px] border border-border bg-bg-elevated p-6 text-small text-content-muted">
                {data.github.reason === "github_error" ? "GitHub data could not be loaded." : "No repositories found."}
              </p>
            ) : visibleRepositories.map((repo) => (
              <RepositoryCard
                key={repo.id}
                {...repo}
                openPullRequests={data.pullRequests.filter((item) => item.repositoryFullName === repo.fullName && item.state === "open").length}
              />
            ))}
          </div>
          {repositoryPageCount > 1 ? (
            <nav aria-label="Repository pages" className="flex items-center justify-center gap-1 pt-1">
              <button
                type="button"
                aria-label="Previous repository page"
                disabled={repositoryPage === 1}
                onClick={() => setRepositoryPage((page) => Math.max(1, page - 1))}
                className="inline-flex h-8 w-8 items-center justify-center text-content-muted transition-colors hover:text-content-primary disabled:pointer-events-none disabled:opacity-35"
              >
                <ChevronLeft size={16} />
              </button>
              {Array.from({ length: repositoryPageCount }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  type="button"
                  aria-label={`Repository page ${page}`}
                  aria-current={page === repositoryPage ? "page" : undefined}
                  onClick={() => setRepositoryPage(page)}
                  className={`inline-flex h-8 min-w-8 items-center justify-center px-2 text-small transition-colors ${
                    page === repositoryPage
                      ? "font-medium text-teal"
                      : "text-content-muted hover:text-content-primary"
                  }`}
                >
                  {page}
                </button>
              ))}
              <button
                type="button"
                aria-label="Next repository page"
                disabled={repositoryPage === repositoryPageCount}
                onClick={() => setRepositoryPage((page) => Math.min(repositoryPageCount, page + 1))}
                className="inline-flex h-8 w-8 items-center justify-center text-content-muted transition-colors hover:text-content-primary disabled:pointer-events-none disabled:opacity-35"
              >
                <ChevronRight size={16} />
              </button>
            </nav>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}
