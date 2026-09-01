import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import type { SurfaceAnalysisFinding } from "@/lib/analysis/types";

type Decision = "must_review" | "review" | "skim" | "ignore";

function decisionFor(findings: SurfaceAnalysisFinding[]): Decision {
  if (findings.some(({ severity }) => severity === "critical" || severity === "high")) return "must_review";
  if (findings.some(({ severity }) => severity === "medium")) return "review";
  if (findings.some(({ severity }) => severity === "low")) return "skim";
  return "ignore";
}

export default async function ReportsPage() {
  const { user } = await getCurrentUser();
  if (!user) redirect("/login");

  const githubResult = await getAuthenticatedGitHubData();
  const pullRequests = githubResult.ok ? githubResult.data.pullRequests : [];
  const records = await Promise.all(
    pullRequests.map(async (pullRequest) => {
      const analysis = await getLatestAnalysisForPullRequest({
        userId: user.id,
        repositoryFullName: pullRequest.repositoryFullName,
        pullRequestNumber: pullRequest.number,
      });
      const findings = analysis?.findings ?? [];

      return {
        pullRequest,
        status: analysis ? "complete" as const : "not_analyzed" as const,
        findings: findings.length,
        summary: analysis?.summary ?? null,
        decision: decisionFor(findings),
        categories: Array.from(new Set(findings.map(({ category }) => category))).slice(0, 3),
      };
    }),
  );

  return (
    <AppShell user={{ displayName: user.displayName, username: user.username, email: user.email, avatarUrl: user.avatarUrl }}>
      {!githubResult.ok || !githubResult.data.github.available ? (
        <section className="mx-auto max-w-[1400px] px-8 py-16">
          <h1 className="text-h3 font-semibold text-content-primary">We couldn&apos;t refresh your attention surface.</h1>
          <p className="mt-2 text-body text-content-secondary">Reconnect GitHub, then refresh your reports.</p>
        </section>
      ) : (
        <ReportsWorkspace records={records} />
      )}
    </AppShell>
  );
}
