import { redirect } from "next/navigation";
import DashboardContent from "@/components/dashboard/DashboardContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getLatestAnalysisForPullRequest, getPullRequestAnalysisLifecycle } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";

export default async function DashboardPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const result = await getAuthenticatedGitHubData();

  const pullRequests = result.ok ? result.data.pullRequests : [];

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

  return <DashboardContent user={user} data={result.ok ? result.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } }} analyses={analyses} lifecycles={lifecycles} />;
}
