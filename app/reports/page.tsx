import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getDashboardAnalysisState } from "@/lib/analysis/repository";
import { buildAssessmentView } from "@/lib/analysis/frontend-contract";
import { resolveRepositoryContext } from "@/lib/repositories/context";

type Decision = "must_review" | "review" | "skim" | "ignore";

function normalizeDecision(status: string): Decision {
  return status === "must_review" || status === "review" || status === "skim" || status === "ignore" ? status : "ignore";
}

function normalizeLifecycleStatus(
  status: string,
): "not_analyzed" | "analyzing" | "complete" | "failed" | "incomplete" {
  switch (status) {
    case "queued":
    case "running":
      return "analyzing";
    case "completed":
      return "complete";
    case "failed":
      return "failed";
    case "stale":
      return "incomplete";
    default:
      return "not_analyzed";
  }
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<{ repository?: string | string[] }>;
}) {
  const { user } = await getCurrentUser();
  if (!user) redirect("/login");
  await requireRepositoryOnboarding(user.id);

  const githubResult = await getAuthenticatedGitHubData();
  if (!githubResult.ok && githubResult.status === 401) {
    redirect("/login?reason=github_reauth");
  }

  const requestedRepository = (await searchParams)?.repository;
  const requestedRepositoryValue = Array.isArray(requestedRepository) ? requestedRepository[0] : requestedRepository;
  const context = await resolveRepositoryContext(
    githubResult.ok ? githubResult.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } },
    requestedRepositoryValue,
  );
  const pullRequests = context.data.pullRequests;
  const persistedState = await getDashboardAnalysisState({ userId: user.id, pullRequests });

  const records = pullRequests.map((pullRequest) => {
      const key = `${pullRequest.repositoryFullName}#${pullRequest.number}`;
      const analysis = persistedState.analyses[key];
      const lifecycleStatus = persistedState.lifecycles[key] ?? "not_analyzed";
      const findings = analysis?.findings ?? [];
      const assessmentView = buildAssessmentView(analysis, {
        status: lifecycleStatus as "not_analyzed" | "queued" | "running" | "completed" | "failed" | "stale",
        analyzedAt: analysis?.analyzedAt ?? null,
        id: analysis?.pullRequest.id ?? null,
        headSha: pullRequest.headSha ?? null,
        stale: !analysis || lifecycleStatus !== "completed",
        current: Boolean(analysis && lifecycleStatus === "completed"),
      });

      return {
        pullRequest,
        status: normalizeLifecycleStatus(analysis ? "completed" : lifecycleStatus),
        findings: findings.length,
        summary: assessmentView.summary,
        decision: normalizeDecision(assessmentView.reviewDecision),
        categories: Array.from(new Set(findings.map(({ category }) => category))).slice(0, 3),
      };
    });

  return (
    <AppShell
      user={{ displayName: user.displayName, username: user.username, email: user.email, avatarUrl: user.avatarUrl }}
      repositories={githubResult.ok ? githubResult.data.repositories : []}
      selectedRepository={context.selectedRepository}
    >
      {!githubResult.ok || !context.data.github.available ? (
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
