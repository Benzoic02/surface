import { redirect } from "next/navigation";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";

export default async function RepositoriesPage() {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const result = await getAuthenticatedGitHubData();
  const pullRequests = result.ok ? result.data.pullRequests : [];

  const analysisMap = Object.fromEntries(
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

  return (
    <RepositoriesContent
      data={result.ok ? result.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } }}
      analysisMap={analysisMap}
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}
