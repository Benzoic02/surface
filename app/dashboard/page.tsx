import { redirect } from "next/navigation";
import DashboardContent from "@/components/dashboard/DashboardContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getLatestAnalysisForPullRequest, getPullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getAuthenticatedGitHubIntegration } from "@/lib/github/service";
import { buildDashboardAnalysisEntries, buildDashboardProjection } from "@/lib/dashboard/projection";
import { bootstrapLatestRelevantPullRequest } from "@/lib/reports/bootstrap";
import { resolveRepositoryContext } from "@/lib/repositories/context";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ repository?: string | string[] }>;
}) {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const result = await getAuthenticatedGitHubData();
  const requestedRepository = (await searchParams)?.repository;
  const requestedRepositoryValue = Array.isArray(requestedRepository) ? requestedRepository[0] : requestedRepository;
  const context = await resolveRepositoryContext(
    result.ok ? result.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } },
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
      console.warn("Surface dashboard bootstrap failed", {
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
  const dashboardData = { ...context.data, pullRequests };

  const analyses = Object.fromEntries(
    await Promise.all(
      pullRequests.map(async (pullRequest) => {
        const analysis = await getLatestAnalysisForPullRequest({
          userId: user.id,
          repositoryFullName: pullRequest.repositoryFullName,
          pullRequestNumber: pullRequest.number,
        });

        return [
          `${pullRequest.repositoryFullName}#${pullRequest.number}`,
          analysis,
        ] as const;
      }),
    ),
  );

  const lifecycles = Object.fromEntries(
    await Promise.all(
      pullRequests.map(async (pullRequest) => {
        const lifecycle = await getPullRequestAnalysisLifecycle({
          userId: user.id,
          repositoryFullName: pullRequest.repositoryFullName,
          pullRequestNumber: pullRequest.number,
        });

        return [
          `${pullRequest.repositoryFullName}#${pullRequest.number}`,
          lifecycle.latestStatus,
        ] as const;
      }),
    ),
  );
  const dashboardProjection = buildDashboardProjection(buildDashboardAnalysisEntries(pullRequests, analyses, lifecycles));

  return <DashboardContent user={user} data={dashboardData} availableRepositories={result.ok ? result.data.repositories : []} selectedRepository={context.selectedRepository} dashboardProjection={dashboardProjection} />;
}
