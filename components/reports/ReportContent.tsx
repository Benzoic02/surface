"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, CheckCircle2, ExternalLink, FileText, Loader2, ShieldAlert } from "lucide-react";
import type { SurfaceAnalysisResult } from "@/lib/analysis/types";
import type { ReportPageData } from "@/lib/reports/data";

const severityStyles = {
  critical: "border-red-500/30 bg-red-500/10 text-red-300",
  high: "border-orange-500/30 bg-orange-500/10 text-orange-300",
  medium: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  low: "border-sky-500/30 bg-sky-500/10 text-sky-300",
} as const;

function formatDate(value: string | null | undefined) {
  if (!value) return "Unknown";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function ReportContent({ initialData }: { initialData: ReportPageData }) {
  const [analysis, setAnalysis] = useState<SurfaceAnalysisResult | null>(initialData.analysis);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const changedFileCount = initialData.changedFiles.length;
  const summary = useMemo(() => {
    if (!analysis) return null;
    const severities = analysis.findings.reduce(
      (acc, finding) => {
        acc[finding.severity] = (acc[finding.severity] ?? 0) + 1;
        return acc;
      },
      {} as Record<string, number>,
    );

    return {
      totalFindings: analysis.findings.length,
      severities,
      summary: analysis.summary,
    };
  }, [analysis]);

  const analyze = async () => {
    setLoading(true);
    setError(null);
    setSubmitted(true);

    try {
      const response = await fetch("/api/analysis", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          owner: initialData.pullRequest.repositoryOwner,
          repository: initialData.pullRequest.repositoryName,
          number: initialData.pullRequest.number,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
        setError(payload.message ?? payload.error ?? "Surface could not complete the analysis.");
        setAnalysis(null);
        return;
      }

      const payload = (await response.json()) as SurfaceAnalysisResult;
      setAnalysis(payload);
    } catch {
      setError("Surface could not complete the analysis. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const statusLabel = loading ? "Analyzing" : analysis ? "Analysis complete" : "Not analyzed";

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card sm:p-10">
        <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Surface report</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-h2 font-semibold text-content-primary">
              {initialData.pullRequest.repositoryFullName} · #{initialData.pullRequest.number}
            </h1>
            <p className="mt-2 text-body text-content-secondary">{initialData.pullRequest.title}</p>
          </div>
          <div className="flex items-center gap-2 text-small text-content-muted">
            <span className="rounded-[4px] border border-border bg-bg-secondary px-2.5 py-1.5">{statusLabel}</span>
            <button
              type="button"
              onClick={() => void analyze()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-[4px] bg-teal px-3 py-2 text-sm font-semibold text-black transition hover:bg-teal/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {analysis ? "Re-analyze" : "Analyze PR"}
            </button>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3 text-small text-content-muted">
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">{initialData.pullRequest.state}</span>
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">by {initialData.pullRequest.author ?? "Unknown author"}</span>
          <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5">{changedFileCount} changed files</span>
          <a href={initialData.pullRequest.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5 text-teal hover:underline">
            View on GitHub <ExternalLink size={14} />
          </a>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <InfoCard label="Created" value={formatDate(initialData.pullRequest.createdAt)} />
          <InfoCard label="Updated" value={formatDate(initialData.pullRequest.updatedAt)} />
          <InfoCard label="Files" value={String(changedFileCount)} />
          <InfoCard label="Context" value={initialData.context.completeness.complete ? "Complete" : "Partial"} />
        </div>
      </section>

      {loading ? (
        <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-content-primary">
            <Loader2 className="h-5 w-5 animate-spin text-teal" />
            <span className="text-h4 font-semibold">Surface is analyzing this pull request.</span>
          </div>
          <p className="mt-3 text-body text-content-secondary">Gathering the relevant code paths and reviewing the changed files for the highest-signal issues.</p>
        </section>
      ) : error ? (
        <section className="rounded-[4px] border border-red-500/20 bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-red-300">
            <ShieldAlert className="h-5 w-5" />
            <h2 className="text-h4 font-semibold">Surface could not complete the analysis.</h2>
          </div>
          <p className="mt-3 text-body text-content-secondary">{error}</p>
        </section>
      ) : !analysis ? (
        <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
          <div className="flex items-center gap-3 text-content-primary">
            <FileText className="h-5 w-5 text-teal" />
            <h2 className="text-h4 font-semibold">Not analyzed</h2>
          </div>
          <p className="mt-3 text-body text-content-secondary">Surface has not yet analyzed this pull request. Click Analyze PR to review the changed files and surface the most important review items.</p>
        </section>
      ) : summary ? (
        <>
          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Summary</p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5 text-small text-content-muted">{changedFileCount} files changed</span>
              <span className="rounded-[4px] border border-border bg-bg-secondary px-3 py-1.5 text-small text-content-muted">{summary.totalFindings} findings</span>
              {Object.entries(summary.severities).length > 0 ? (
                Object.entries(summary.severities).map(([severity, count]) => (
                  <span key={severity} className={`rounded-[4px] border px-3 py-1.5 text-small ${severityStyles[severity as keyof typeof severityStyles] ?? "border-border bg-bg-secondary text-content-muted"}`}>
                    {severity}: {count}
                  </span>
                ))
              ) : null}
            </div>
            <p className="mt-5 text-body text-content-primary">{analysis.summary}</p>
          </section>

          <section className="rounded-[4px] border border-border bg-bg-elevated p-8 shadow-card">
            <div className="flex items-center justify-between gap-3">
              <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Findings</p>
              <span className="rounded-[4px] border border-border bg-bg-secondary px-2.5 py-1.5 text-small text-content-muted">{analysis.model}</span>
            </div>

            {analysis.findings.length === 0 ? (
              <div className="mt-5 rounded-[4px] border border-emerald-500/20 bg-emerald-500/10 p-4">
                <div className="flex items-center gap-2 text-emerald-300">
                  <CheckCircle2 className="h-5 w-5" />
                  <h3 className="text-h4 font-semibold">No issues requiring attention</h3>
                </div>
                <p className="mt-2 text-body text-content-secondary">Surface did not identify any significant review findings in the analyzed changes.</p>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {analysis.findings.map((finding, index) => (
                  <article key={`${finding.filePath}-${index}`} className="rounded-[4px] border border-border bg-bg-secondary p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className={`rounded-[4px] border px-2.5 py-1 text-small font-semibold ${severityStyles[finding.severity] ?? "border-border bg-bg-secondary text-content-muted"}`}>
                          {finding.severity.toUpperCase()}
                        </span>
                        <h3 className="text-base font-semibold text-content-primary">{finding.title}</h3>
                      </div>
                      <span className="text-small text-content-muted">{finding.category}</span>
                    </div>
                    <p className="mt-3 text-body text-content-primary">{finding.explanation}</p>
                    <div className="mt-3 rounded-[4px] border border-border bg-bg-elevated p-3">
                      <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Evidence</p>
                      <p className="mt-2 text-small text-content-secondary">{finding.evidence}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-3 text-small text-content-muted">
                      <span>{finding.filePath}</span>
                      {finding.startLine !== null && finding.endLine !== null ? <span>Lines {finding.startLine}-{finding.endLine}</span> : null}
                    </div>
                    {finding.suggestedFix ? (
                      <div className="mt-3 rounded-[4px] border border-teal/20 bg-teal/5 p-3">
                        <p className="text-caption uppercase tracking-[0.18em] text-content-muted">Recommendation</p>
                        <p className="mt-2 text-small text-content-primary">{finding.suggestedFix}</p>
                      </div>
                    ) : null}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}

      <section className="rounded-[4px] border border-border bg-bg-elevated p-6 shadow-card">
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

function InfoCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[4px] border border-border bg-bg-secondary p-4">
      <p className="text-caption uppercase tracking-[0.18em] text-content-muted">{label}</p>
      <p className="mt-2 text-body font-medium text-content-primary">{value}</p>
    </div>
  );
}
