import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { getLatestAnalysisForPullRequest, getPullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import { buildAssessmentView } from "@/lib/analysis/frontend-contract";
import { bootstrapLatestRelevantPullRequest } from "@/lib/reports/bootstrap";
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

  const githubResult = await getAuthenticatedGitHubData();
  const requestedRepository = (await searchParams)?.repository;
  const requestedRepositoryValue = Array.isArray(requestedRepository) ? requestedRepository[0] : requestedRepository;
  const context = await resolveRepositoryContext(
    githubResult.ok ? githubResult.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } },
    requestedRepositoryValue,
  );
  const integrationResult = await getAuthenticatedGitHubIntegration();
  let latestBootstrap = null;
  if (integrationResult.ok) {
    try {
      latestBootstrap = await bootstrapLatestRelevantPullRequest(
        integrationResult.integration,
        context.selectedRepository,
      );
    } catch (error) {
      console.warn("Surface reports bootstrap failed", {
        userId: integrationResult.integration.userId,
        error: error instanceof Error ? error.message : "unknown_error",
      });
    }
  }

  const latestPullRequest = latestBootstrap?.pullRequest;
  const pullRequests = latestPullRequest && !context.data.pullRequests.some(
    (pullRequest) => pullRequest.repositoryFullName === latestPullRequest.repositoryFullName && pullRequest.number === latestPullRequest.number,
  )
    ? [...context.data.pullRequests, latestPullRequest]
    : context.data.pullRequests;

  const records = await Promise.all(
    pullRequests.map(async (pullRequest) => {
      const analysis = await getLatestAnalysisForPullRequest({
        userId: user.id,
        repositoryFullName: pullRequest.repositoryFullName,
        pullRequestNumber: pullRequest.number,
      });
      const lifecycle = await getPullRequestAnalysisLifecycle({
        userId: user.id,
        repositoryFullName: pullRequest.repositoryFullName,
        pullRequestNumber: pullRequest.number,
      });
      const findings = analysis?.findings ?? [];
      const assessmentView = buildAssessmentView(analysis, {
        status: lifecycle.latestStatus,
        analyzedAt: analysis?.analyzedAt ?? null,
        id: analysis?.pullRequest.id ?? null,
        headSha: null,
        stale: !analysis || lifecycle.latestStatus !== "completed",
        current: Boolean(analysis && lifecycle.latestStatus === "completed"),
      });

      return {
        pullRequest,
        status: normalizeLifecycleStatus(lifecycle.latestStatus),
        findings: findings.length,
        summary: assessmentView.summary,
        decision: normalizeDecision(assessmentView.reviewDecision),
        categories: Array.from(new Set(findings.map(({ category }) => category))).slice(0, 3),
      };
    }),
  );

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
