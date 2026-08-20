import type { ComponentType } from "react";
import AppShell from "@/components/layout/AppShell";
import RepositoryCard from "@/components/ui/RepositoryCard";
import SurfaceScore from "@/components/ui/SurfaceScore";
import type { AuthenticatedUser } from "@/lib/auth/get-current-user";
import { FolderGit2, FileDiff } from "lucide-react";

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
    getMetadataValue(metadata, ["full_name", "name", "user_name", "preferred_username"]) ??
    user.displayName ??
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

const repositories = [
  { name: "api-server", openPullRequests: 4, avgScore: 7.8, reviewTimeSavedHrs: 5.4, lastAnalyzed: "2 hours ago" },
  { name: "web-frontend", openPullRequests: 3, avgScore: 6.4, reviewTimeSavedHrs: 3.2, lastAnalyzed: "40 minutes ago" },
  { name: "mobile-app", openPullRequests: 2, avgScore: 9.1, reviewTimeSavedHrs: 2.1, lastAnalyzed: "1 day ago" },
];

const attentionQueue = [
  { number: 1, severity: "critical", repo: "api-server", title: "Refactor authentication middleware", score: 9.4, reason: "Touches authentication logic and session management.", impact: "High risk review, should be audited first." },
  { number: 2, severity: "high", repo: "billing", title: "Update payment processing logic", score: 8.7, reason: "Modifies retry logic and idempotency handling.", impact: "High-impact billing flow change." },
  { number: 3, severity: "high", repo: "api-server", title: "Database schema migration", score: 8.1, reason: "Alters user and organization related tables.", impact: "Schema changes require careful review." },
];

const stats = {
  prCount: 23,
  highRisk: 7,
  reviewTimeSavedHrs: 18.6,
  linesToReview: 34,
  changedLines: 428,
  totalRepositories: repositories.length,
};

function StatCard({ icon: Icon, label, value, detail }: { icon: ComponentType<{ className?: string }>; label: string; value: string; detail?: string }) {
  const iconColor = label === "High Risk PRs" ? "text-[#ff0066]" : "text-teal";

  return (
    <div className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
      <div className="flex items-center gap-4">
        <div className={`flex h-12 w-12 items-center justify-center rounded-[4px] bg-bg-hover ${iconColor}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <p className="text-caption text-content-muted">{label}</p>
          <p className="mt-1 text-h3 font-semibold text-content-primary">{value}</p>
        </div>
      </div>
      {detail ? <p className="mt-4 text-small text-content-muted">{detail}</p> : null}
    </div>
  );
}

function AttentionRowCard({ item }: { item: (typeof attentionQueue)[number] }) {
  const accent = item.severity === "critical" ? "from-rose-500/10 to-rose-400/5 border-rose-500/20" : "from-amber-500/10 to-amber-400/5 border-amber-500/20";

  return (
    <article className={`overflow-hidden rounded-[4px] border border-border bg-bg-secondary p-6 shadow-card ${accent}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3 text-caption uppercase tracking-[0.18em] text-content-muted">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-teal/10 text-sm font-semibold text-teal">
              {item.number}
            </span>
            <span>{item.severity.toUpperCase()}</span>
            <span>{item.repo}</span>
          </div>
          <h3 className="mt-4 text-xl font-semibold text-content-primary">{item.title}</h3>
          <p className="mt-3 text-small text-content-secondary">{item.reason}</p>
        </div>

        <div className="flex flex-col items-start gap-3 sm:items-end">
          <SurfaceScore score={item.score} size="sm" />
          <div className="rounded-[4px] border border-border bg-bg-primary px-4 py-3 text-xs text-content-muted text-right">
            <p className="font-semibold text-content-primary">Why it matters</p>
            <p className="mt-1 text-small">{item.impact}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function DashboardContent({ user }: { user: AuthenticatedUser }) {
  const displayName = getDisplayName(user);
  const avatarUrl = getAvatarUrl(user);
  const username =
    getMetadataValue(user.userMetadata ?? {}, ["user_name", "login", "preferred_username", "username"]) ??
    user.username ??
    (user.email ? user.email.split("@")[0] : null);

  return (
    <AppShell
      user={
        avatarUrl
          ? { displayName, username, email: user.email ?? null, avatarUrl }
          : { displayName, username, email: user.email ?? null, avatarUrl: null }
      }
    >
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 lg:px-8">
        <div className="space-y-3">
          <h1 className="text-h2 font-semibold text-content-primary">Hey, {displayName} 👋</h1>
          <p className="text-body text-content-muted">
            Surface has analyzed {stats.prCount} pull requests across {stats.totalRepositories} repositories.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard icon={FileDiff} label="PRs Analyzed" value={`${stats.prCount}`} />
          <StatCard icon={HighRiskPrsIcon} label="High Risk PRs" value={`${stats.highRisk}`} />
          <StatCard icon={ReviewTimeSavedIcon} label="Review Time Saved" value={`${stats.reviewTimeSavedHrs.toFixed(1)} hrs`} />
          <StatCard
            icon={FolderGit2}
            label="Lines to Review"
            value={`${stats.linesToReview}`}
            detail={`out of ${stats.changedLines} changed`}
          />
        </div>

        <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Today&apos;s Attention</p>
              <h2 className="mt-3 text-h3 font-semibold text-content-primary">Pull requests that need your review first</h2>
            </div>
            <button className="inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-caption text-content-muted transition-colors duration-150 hover:bg-bg-hover">
              View all queue
            </button>
          </div>

          <div className="mt-6 grid gap-4">
            {attentionQueue.map((item) => (
              <AttentionRowCard key={item.number} item={item} />
            ))}
          </div>

          <p className="mt-6 text-small text-content-muted">
            Surface analyzes what changed, not just how much. Focus on what matters.
          </p>
        </section>

        <section className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-card-title font-semibold text-content-primary">Repositories</h2>
              <p className="text-small text-content-muted">Connect a repository to start analyzing or review your current repo health.</p>
            </div>
            <button className="inline-flex items-center rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-caption text-content-muted transition-colors duration-150 hover:bg-bg-hover">
              View all repositories
            </button>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {repositories.map((repo) => (
              <RepositoryCard key={repo.name} {...repo} />
            ))}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
