import { ArrowUpRight, GitPullRequest, Globe2, LockKeyhole } from "lucide-react";

interface RepositoryCardProps {
  name: string;
  owner: string;
  description: string | null;
  isPrivate: boolean;
  updatedAt: string;
  url: string;
  openPullRequests: number;
}

export default function RepositoryCard({
  name,
  owner,
  description,
  isPrivate,
  updatedAt,
  url,
  openPullRequests,
}: RepositoryCardProps) {
  return (
    <a href={`/repositories?repo=${encodeURIComponent(`${owner}/${name}`)}`} className="block rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card transition-colors duration-150 hover:border-teal/40">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-caption uppercase tracking-[0.16em] text-content-muted">{owner}</p>
          <h3 className="mt-2 truncate text-card-title font-semibold text-content-primary">{name}</h3>
          <p className="mt-2 line-clamp-2 min-h-10 text-small text-content-muted">
            {description || "No description provided by GitHub."}
          </p>
        </div>
        <ArrowUpRight size={17} className="shrink-0 text-content-muted" aria-label={`Open ${owner}/${name}`} />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-5 border-t border-border pt-4 text-small text-content-muted">
        <span className="flex items-center gap-1.5">
          <GitPullRequest size={16} strokeWidth={2} />
          {openPullRequests} open
        </span>
        <span className="flex items-center gap-1.5">
          {isPrivate ? <LockKeyhole size={16} strokeWidth={2} /> : <Globe2 size={16} strokeWidth={2} />}
          {isPrivate ? "Private" : "Public"}
        </span>
        <span>Updated {new Date(updatedAt).toLocaleDateString("en-US", { timeZone: "UTC" })}</span>
      </div>
    </a>
  );
}
