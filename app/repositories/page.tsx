import { redirect } from "next/navigation";
import RepositoriesContent from "@/components/repositories/RepositoriesContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
import { getLatestAnalysesForRepositories, getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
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

  await requireRepositoryOnboarding(user.id);
  const result = await getAuthenticatedGitHubData({ includeContributors: true });
  if (!result.ok && result.status === 401) {
    redirect("/login?reason=github_reauth");
  }

  const requestedRepository = (await searchParams)?.repository;
  const requestedRepositoryValue = Array.isArray(requestedRepository) ? requestedRepository[0] : requestedRepository;
  const context = await resolveRepositoryContext(result.data, requestedRepositoryValue);
  const pageData = result.data;
  const pullRequests = pageData.pullRequests;

  const [analysisMap, repositoryAnalysisMap] = await Promise.all([
    Object.fromEntries(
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
    ),
    getLatestAnalysesForRepositories({
      userId: user.id,
      repositoryFullNames: pageData.repositories.map((repository) => repository.fullName),
    }),
  ]);

  return (
    <RepositoriesContent
      data={pageData}
      analysisMap={analysisMap}
      repositoryAnalysisMap={repositoryAnalysisMap}
      availableRepositories={result.data.repositories}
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
