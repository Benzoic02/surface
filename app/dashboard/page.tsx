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

  if (!result.ok && result.status === 401) {
    redirect("/login?reason=github_reauth");
  }

  if (result.ok && !result.data.github.available && result.data.github.reason === "no_token") {
    redirect("/login?reason=github_reauth");
  }

  const requestedRepository = (await searchParams)?.repository;
  const requestedRepositoryValue = Array.isArray(requestedRepository) ? requestedRepository[0] : requestedRepository;
  const context = await resolveRepositoryContext(result.data, requestedRepositoryValue);

  const pullRequests = context.data.pullRequests;
  const dashboardData = context.data;

  const persistedState = await getDashboardAnalysisState({
    userId: user.id,
    pullRequests,
  });
  const analyses = persistedState.analyses;
  const lifecycles = persistedState.lifecycles;
  const dashboardProjection = buildDashboardProjection(buildDashboardAnalysisEntries(pullRequests, analyses, lifecycles));

  return <DashboardContent user={user} data={dashboardData} availableRepositories={result.data.repositories} selectedRepository={context.selectedRepository} dashboardProjection={dashboardProjection} />;
}
