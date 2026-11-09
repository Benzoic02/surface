import { redirect } from "next/navigation";
import Link from "next/link";
import DashboardContent from "@/components/dashboard/DashboardContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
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

  await requireRepositoryOnboarding(user.id);
  const result = await getAuthenticatedGitHubData();

  if (!result.ok && result.status === 401) {
    redirect("/login?reason=github_reauth");
  }

  if (result.ok && !result.data.github.available) {
    redirect("/login?reason=github_reauth");
  }

  if (!result.ok) {
    return (
      <main className="grid min-h-screen place-items-center bg-bg-primary px-4 py-6 text-content-secondary">
        <section className="w-full max-w-lg rounded-[4px] border border-border bg-bg-secondary px-6 py-8 text-center shadow-card">
          <h1 className="text-2xl font-semibold text-content-primary">Dashboard data is unavailable</h1>
          <p className="mt-3 text-sm text-content-secondary">
            Surface couldn&apos;t load your GitHub repositories and pull requests. Please try again.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center rounded-[4px] bg-teal px-3 py-2 text-sm font-semibold text-black transition-colors hover:bg-teal/90"
            >
              Try again
            </Link>
            <Link
              href="/login?reason=github_reauth"
              className="inline-flex items-center rounded-[4px] border border-border bg-bg-primary px-3 py-2 text-sm font-semibold text-content-primary transition-colors hover:border-teal/40 hover:text-teal"
            >
              Sign in again
            </Link>
          </div>
        </section>
      </main>
    );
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
