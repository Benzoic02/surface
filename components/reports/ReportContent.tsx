"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, FileText, Loader2, RefreshCw, ShieldAlert } from "lucide-react";
import type { SurfaceAnalysisFinding, SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { ReportPageData } from "@/lib/reports/data";

const decisionMeta = {
  must_review: { label: "MUST REVIEW", className: "border-red-500/30 bg-red-500/10 text-red-200" },
  review: { label: "REVIEW", className: "border-orange-500/30 bg-orange-500/10 text-orange-200" },
  skim: { label: "SKIM", className: "border-amber-500/30 bg-amber-500/10 text-amber-200" },
  ignore: { label: "IGNORE", className: "border-slate-500/30 bg-slate-500/10 text-slate-200" },
} as const;

function formatDate(value: string | null | undefined) {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function buildAttentionSummary(data: ReportPageData) {
  const findings = data.analysis?.findings ?? [];
  const mustReview = findings.filter((finding) => finding.severity === "critical" || finding.severity === "high").length;
  const review = findings.filter((finding) => finding.severity === "medium").length;
  const skim = findings.filter((finding) => finding.severity === "low").length;
  const totalFiles = Math.max(data.changedFiles.length || 1, 1);
  const promotedUnits = mustReview + review;
  const compressionPercent = totalFiles ? Math.max(0, Math.round(((totalFiles - promotedUnits) / totalFiles) * 100)) : 0;
  const confidence = findings.length
    ? Number((findings.reduce((sum, item) => sum + (Number(item.confidence) || 0), 0) / findings.length).toFixed(2))
    : 0;

  const attentionLevel = mustReview > 0 ? "HIGH ATTENTION" : review > 0 ? "MODERATE ATTENTION" : skim > 0 ? "LOW ATTENTION" : "NO HUMAN ATTENTION REQUIRED";
  const primaryMessage = promotedUnits === 1 ? "1 change requires human attention" : `${promotedUnits} changes require human attention`;

  return {
    attentionLevel,
    promotedUnits,
    totalUnits: totalFiles,
    compressionPercent,
    confidence,
    tiers: { must_review: mustReview, review, skim, ignore: Math.max(totalFiles - promotedUnits - skim, 0) },
    summary: data.analysis?.summary ?? "Surface has not yet identified a review-priority change surface.",
    primaryMessage,
    levelLabel: mustReview > 0 ? "Human attention required" : review > 0 ? "Human attention likely required" : "Low attention surface",
  };
}

export function ReportContent({ initialData }: { initialData: ReportPageData }) {
  const [analysis] = useState<SurfaceAnalysisResult | null>(initialData.analysis);
  const [loading, setLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "queued" | "analyzing" | "complete" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const changedFileCount = initialData.changedFiles.length;
  const summary = useMemo(() => buildAttentionSummary({ ...initialData, analysis: analysis ?? initialData.analysis }), [analysis, initialData]);

  const analyze = async () => {
    setLoading(true);
    setError(null);

    try {
      setSyncStatus("syncing");
      const response = await fetch("/api/repositories/sync-analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: initialData.pullRequest.repositoryOwner,
          repository: initialData.pullRequest.repositoryName,
          number: initialData.pullRequest.number,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string; message?: string; traceId?: string };
        setSyncStatus("failed");
        setError(`${payload.message ?? "Surface could not complete the analysis."}${payload.traceId ? ` Trace: ${payload.traceId}` : ""}`);
        return;
      }

      const payload = (await response.json()) as { status?: string; error?: string; jobId?: string; traceId?: string };
      if (payload.status === "queued") setSyncStatus("queued");
      if (payload.status === "analyzing") setSyncStatus("analyzing");
      if (payload.status === "complete") {
        setSyncStatus("complete");
        window.location.reload();
      } else {
        const pollStartedAt = Date.now();
        const poll = async (): Promise<void> => {
          if (Date.now() - pollStartedAt > 90_000) {
            setSyncStatus("failed");
            setError("Analysis is still queued. Refresh this report shortly to see the result.");
            return;
          }

          const statusResponse = await fetch(`/api/repositories/sync-analyze?owner=${encodeURIComponent(initialData.pullRequest.repositoryOwner)}&repository=${encodeURIComponent(initialData.pullRequest.repositoryName)}&number=${initialData.pullRequest.number}`, { cache: "no-store" });
          const statusPayload = (await statusResponse.json()) as { status?: string; error?: string; traceId?: string };
          if (statusPayload.status === "complete") {
            setSyncStatus("complete");
            window.location.reload();
            return;
          }
          if (statusPayload.status === "failed" || statusPayload.status === "stale") {
            setSyncStatus("failed");
            setError(`${statusPayload.error ?? "ANALYSIS_FAILED"}${statusPayload.traceId ? ` Trace: ${statusPayload.traceId}` : ""}`);
            return;
          }
          setSyncStatus(statusPayload.status === "running" ? "analyzing" : "queued");
          window.setTimeout(() => void poll(), 2000);
        };
        await poll();
      }
    } catch {
      setSyncStatus("failed");
      setError("Surface could not complete the analysis. Please try again.");
      setSyncStatus("failed");
    } finally {
      setLoading(false);
    }
  };

  const attentionItems = (analysis?.findings ?? []).map((finding, index) => ({
    ...finding,
    key: `${finding.filePath}-${index}`,
    decision: severityToDecision(finding.severity),
  }));

  const validationState = analysis
    ? analysis.context.complete
      ? "Validation evidence available"
      : "Validation evidence incomplete"
    : "Validation not available";

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-3 py-6 lg:px-0">
      <header className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">{initialData.pullRequest.repositoryFullName}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2 text-h4 text-content-secondary">
              <span className="font-medium text-content-primary">#{initialData.pullRequest.number}</span>
              <span>•</span>
              <span>{initialData.pullRequest.title}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-small text-content-muted">
              <span>{initialData.pullRequest.author ?? "Unknown author"}</span>
              <span>•</span>
              <span>{initialData.pullRequest.state}</span>
              <span>•</span>
              <span>{formatDate(initialData.pullRequest.createdAt)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={analyze}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-[4px] border border-teal/40 bg-teal/10 px-3 py-2 text-small font-medium text-teal transition hover:bg-teal/20 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              {loading ? "Syncing" : "Sync & analyze"}
            </button>
            <a
              href={initialData.pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-[4px] border border-border bg-bg-secondary px-3 py-2 text-small font-medium text-content-primary transition hover:border-teal/40 hover:text-teal"
            >
              Open on GitHub
              <ExternalLink size={14} />
            </a>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 text-small text-content-muted">
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">{changedFileCount} files changed</span>
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">+{initialData.pullRequest.additions ?? 0}</span>
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">-{initialData.pullRequest.deletions ?? 0}</span>
        </div>
      </header>

      {loading ? (
        <section className="rounded-[8px] border border-border bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-content-primary">
            <Loader2 className="h-5 w-5 animate-spin text-teal" />
            <span className="text-h4 font-semibold">Building attention surface...</span>
          </div>
          <p className="mt-3 text-body text-content-secondary">Fetching repository context · Evaluating changed files · Assessing evidence · Preparing the review surface</p>
        </section>
      ) : error ? (
        <section className="rounded-[8px] border border-red-500/20 bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-red-300">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="text-h4 font-semibold">Surface could not complete the analysis.</h2>
          </div>
          <p className="mt-3 text-body text-content-secondary">{error}</p>
        </section>
      ) : !analysis ? (
        <section className="rounded-[8px] border border-border bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-content-primary">
            <FileText className="h-5 w-5 text-teal" />
            <h2 className="text-h4 font-semibold">Surface has not analyzed this PR yet.</h2>
          </div>
          <p className="mt-3 text-body text-content-secondary">Run analysis to build the attention surface and identify the review-worthy changes.</p>
        </section>
      ) : (
        <>
          <section className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Attention Surface</p>
                <h2 className="mt-3 text-h2 font-semibold text-content-primary">{summary.primaryMessage}</h2>
                <p className="mt-2 text-body text-content-secondary">{summary.summary}</p>
              </div>
              <div className="rounded-[6px] border border-border bg-bg-secondary px-4 py-3 text-right">
                <div className="text-caption uppercase tracking-[0.16em] text-content-muted">Confidence</div>
                <div className="mt-1 text-h4 font-semibold text-content-primary">{summary.confidence ? `${Math.round(summary.confidence * 100)}%` : "n/a"}</div>
              </div>
            </div>

            <p className="mt-4 text-small text-content-secondary">Surface&apos;s deterministic engine identified this as a review-priority surface based on the actual code changes, repository context, and validation signals.</p>

            <div className="mt-6 grid gap-3 sm:grid-cols-4">
              {[
                ["must_review", summary.tiers.must_review],
                ["review", summary.tiers.review],
                ["skim", summary.tiers.skim],
                ["ignore", summary.tiers.ignore],
              ].map(([key, value]) => {
                const tierKey = key as keyof typeof decisionMeta;
                return (
                  <div key={tierKey} className={`rounded-[6px] border p-3 ${decisionMeta[tierKey].className}`}>
                    <div className="text-small uppercase tracking-[0.14em]">{decisionMeta[tierKey].label}</div>
                    <div className="mt-2 text-h4 font-semibold">{String(value)}</div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 rounded-[6px] border border-border bg-bg-secondary p-4">
              <div className="flex items-center justify-between gap-2 text-small uppercase tracking-[0.16em] text-content-muted">
                <span>{changedFileCount} changed files</span>
                <span>{summary.promotedUnits} promoted</span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-bg-elevated">
                <div className="h-full rounded-full bg-gradient-to-r from-teal via-amber to-red-500" style={{ width: `${Math.min(100, Math.max(10, summary.compressionPercent))}%` }} />
              </div>
              <p className="mt-2 text-small text-content-secondary">Surface compressed {changedFileCount} files into {summary.promotedUnits} attention-worthy review items.</p>
            </div>
          </section>

          <section className="grid gap-6 xl:grid-cols-[1.45fr_0.7fr]">
            <div className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Changes requiring attention</p>

              <div className="mt-4 space-y-3">
                {attentionItems.map((item, index) => {
                  const open = Boolean(expanded[item.key]);
                  return (
                    <div key={item.key} className="rounded-[6px] border border-border bg-bg-secondary p-4">
                      <button type="button" className="flex w-full items-center justify-between gap-4 text-left" onClick={() => setExpanded((current) => ({ ...current, [item.key]: !open }))}>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-small text-content-muted">{String(index + 1).padStart(2, "0")}</span>
                            <span className={`rounded-[4px] border px-2 py-1 text-small font-semibold ${decisionMeta[item.decision].className}`}>
                              {decisionMeta[item.decision].label}
                            </span>
                          </div>
                          <p className="mt-2 text-body font-medium text-content-primary">{item.filePath}</p>
                          <p className="mt-1 text-small text-content-secondary">{item.title}</p>
                        </div>
                        {open ? <ChevronUp size={18} className="text-content-muted" /> : <ChevronDown size={18} className="text-content-muted" />}
                      </button>

                      {open ? (
                        <div className="mt-4 border-t border-border pt-4">
                          <p className="text-small text-content-secondary">{item.explanation}</p>
                          <div className="mt-4 grid gap-3 md:grid-cols-2">
                            <div className="rounded-[4px] border border-border bg-bg-elevated p-3">
                              <p className="text-caption uppercase tracking-[0.16em] text-content-muted">Evidence</p>
                              <p className="mt-2 text-small text-content-secondary">{item.evidence}</p>
                            </div>
                            <div className="rounded-[4px] border border-border bg-bg-elevated p-3">
                              <p className="text-caption uppercase tracking-[0.16em] text-content-muted">Confidence</p>
                              <p className="mt-2 text-small text-content-primary">{Math.round((item.confidence ?? 0) * 100)}%</p>
                            </div>
                          </div>
                          {item.suggestedFix ? (
                            <div className="mt-4 rounded-[4px] border border-border bg-bg-elevated p-3 text-small text-content-secondary">
                              <span className="font-medium text-content-primary">Suggested fix:</span> {item.suggestedFix}
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>

            <aside className="space-y-6">
              <div className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
                <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Validation</p>
                <p className="mt-3 text-body text-content-primary">{validationState}</p>
                <p className="mt-3 text-small text-content-secondary">The UI reflects the validation evidence available in the persisted analysis. Missing checks are reported as unavailable rather than assumed to be clean.</p>
              </div>

              <div className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
                <p className="text-caption uppercase tracking-[0.2em] text-content-muted">AI context</p>
                <p className="mt-3 text-body text-content-primary">AI context unavailable</p>
                <p className="mt-3 text-small text-content-secondary">Surface&apos;s deterministic assessment remains the source of truth for this review surface.</p>
              </div>

              <div className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
                <p className="text-caption uppercase tracking-[0.2em] text-content-muted">What Surface doesn&apos;t know</p>
                <p className="mt-3 text-body text-content-primary">
                  {analysis.context.complete ? "The available context is complete enough to assess the review surface without guessing." : "Some context was unavailable, so this assessment remains provisional."}
                </p>
              </div>
            </aside>
          </section>

          <section className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Evidence</p>
            <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {Object.entries(
                attentionItems.reduce<Record<string, number>>((acc, item) => {
                  acc[item.category] = (acc[item.category] ?? 0) + 1;
                  return acc;
                }, {}),
              ).map(([category, count]) => (
                <div key={category} className="rounded-[6px] border border-border bg-bg-secondary p-4">
                  <p className="text-small uppercase tracking-[0.12em] text-content-muted">{category}</p>
                  <p className="mt-2 text-h4 font-semibold text-content-primary">{count}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Reasoning</p>
            <p className="mt-3 text-body text-content-primary">{analysis.summary}</p>
          </section>
        </>
      )}

      {syncStatus !== "idle" && !loading ? (
        <p className="text-small text-content-muted" role="status">
          {syncStatus === "complete" ? "Analysis complete" : syncStatus === "failed" ? "Analysis failed" : syncStatus === "queued" ? "Analysis queued" : "Analyzing"}
        </p>
      ) : null}

      <section className="rounded-[8px] border border-border bg-bg-elevated p-6 shadow-card">
        <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Changed files</p>
        <div className="mt-4 space-y-3">
          {initialData.changedFiles.map((file) => (
            <div key={`${file.path}-${file.status}`} className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-border bg-bg-secondary p-3">
              <div>
                <p className="text-small font-medium text-content-primary">{file.path}</p>
                <p className="mt-1 text-small text-content-muted">{file.status} · +{file.additions} / -{file.deletions}</p>
              </div>
              <span className="rounded-[4px] border border-border bg-bg-elevated px-2.5 py-1 text-small text-content-muted">{file.isBinary ? "Binary" : "Patch available"}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function severityToDecision(severity: SurfaceAnalysisFinding["severity"]): keyof typeof decisionMeta {
  if (severity === "critical" || severity === "high") return "must_review";
  if (severity === "medium") return "review";
  return "skim";
}
