interface SurfaceScoreProps {
  /** 0–10 attention score */
  score: number;
  size?: "sm" | "md" | "lg";
  /** Overrides the numeric band with the Critical (danger) state */
  critical?: boolean;
  showMax?: boolean;
}

function getScoreColor(score: number, critical?: boolean) {
  if (critical) return { text: "text-danger", dot: "bg-danger" };
  if (score === 10) return { text: "text-score-perfect", dot: "bg-score-perfect" };
  if (score >= 7) return { text: "text-score-high", dot: "bg-score-high" };
  if (score >= 4) return { text: "text-score-mid", dot: "bg-score-mid" };
  return { text: "text-score-low", dot: "bg-score-low" };
}

const SIZE_MAP = {
  sm: { number: "text-small", max: "text-caption" },
  md: { number: "text-h3", max: "text-small" },
  lg: { number: "text-h1", max: "text-body" },
} as const;

export default function SurfaceScore({
  score,
  size = "md",
  critical = false,
  showMax = true,
}: SurfaceScoreProps) {
  const { text, dot } = getScoreColor(score, critical);
  const sizing = SIZE_MAP[size];

  return (
    <span className="inline-flex items-baseline gap-1.5 font-mono">
      <span className={`h-1.5 w-1.5 flex-shrink-0 rounded-full ${dot}`} />
      <span className={`${sizing.number} font-semibold ${text}`}>
        {critical ? "—" : score.toFixed(1)}
      </span>
      {!critical && showMax && (
        <span className={`${sizing.max} text-content-muted`}>/10</span>
      )}
      {critical && <span className={`${sizing.max} ${text}`}>Critical</span>}
    </span>
  );
}
