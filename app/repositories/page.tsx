import { redirect } from "next/navigation";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { resolveRepositoryContext } from "@/lib/repositories/context";

export default async function RepositoriesPage({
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
  const pageData = result.ok ? result.data : { repositories: [], pullRequests: [], github: { available: false, reason: null } };
  const pullRequests = pageData.pullRequests;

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
      data={pageData}
      analysisMap={analysisMap}
      availableRepositories={result.ok ? result.data.repositories : []}
      selectedContextRepository={context.selectedRepository}
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
    />
  );
}
