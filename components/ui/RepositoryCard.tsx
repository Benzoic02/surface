import { GitPullRequest, Clock } from "lucide-react";
import SurfaceScore from "./SurfaceScore";

interface RepositoryCardProps {
  name: string;
  openPullRequests: number;
  avgScore: number;
  reviewTimeSavedHrs: number;
  lastAnalyzed: string;
}

export default function RepositoryCard({
  name,
  openPullRequests,
  avgScore,
  reviewTimeSavedHrs,
  lastAnalyzed,
}: RepositoryCardProps) {
  return (
    <div className="rounded-lg border border-border bg-bg-elevated p-6 shadow-card transition-colors duration-150 hover:border-teal/40">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-card-title font-semibold text-content-primary">
            {name}
          </h3>
          <p className="mt-1 text-small text-content-muted">
            Last analyzed {lastAnalyzed}
          </p>
        </div>
        <SurfaceScore score={avgScore} size="md" />
      </div>

      <div className="mt-6 flex items-center gap-6 border-t border-border pt-4 text-small text-content-muted">
        <span className="flex items-center gap-1.5">
          <GitPullRequest size={16} strokeWidth={2} />
          {openPullRequests} open
        </span>
        <span className="flex items-center gap-1.5">
          <Clock size={16} strokeWidth={2} />
          {reviewTimeSavedHrs.toFixed(1)} hrs saved
        </span>
      </div>
    </div>
  );
}
