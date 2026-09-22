import { redirect } from "next/navigation";
import DashboardContent from "@/components/dashboard/DashboardContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getDashboardAnalysisState } from "@/lib/analysis/repository";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { buildDashboardAnalysisEntries, buildDashboardProjection } from "@/lib/dashboard/projection";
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

  const pullRequests = context.data.pullRequests;
  const dashboardData = context.data;

  const persistedState = await getDashboardAnalysisState({
    userId: user.id,
    pullRequests,
  });
  const analyses = persistedState.analyses;
  const lifecycles = persistedState.lifecycles;
  const dashboardProjection = buildDashboardProjection(buildDashboardAnalysisEntries(pullRequests, analyses, lifecycles));

  return <DashboardContent user={user} data={dashboardData} availableRepositories={result.ok ? result.data.repositories : []} selectedRepository={context.selectedRepository} dashboardProjection={dashboardProjection} />;
}
