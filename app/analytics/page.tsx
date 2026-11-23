import { redirect } from "next/navigation";
import AnalyticsContent from "@/components/analytics/AnalyticsContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
import { getAuthenticatedGitHubData } from "@/lib/github/catalog";
import { getLatestAnalysisForPullRequest } from "@/lib/analysis/repository";
import { aggregateAnalyticsData, decisionFor } from "@/lib/analytics/dashboard";
import { resolveRepositoryContext } from "@/lib/repositories/context";

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams?: Promise<{ repository?: string | string[] }>;
}) {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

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
  const records = await Promise.all(
    pullRequests.map(async (pullRequest) => {
      const analysis = await getLatestAnalysisForPullRequest({
        userId: user.id,
        repositoryFullName: pullRequest.repositoryFullName,
        pullRequestNumber: pullRequest.number,
      });

      const findings = analysis?.findings ?? [];
      return {
        repositoryFullName: pullRequest.repositoryFullName,
        number: pullRequest.number,
        title: pullRequest.title,
        updatedAt: pullRequest.updatedAt,
        findings: findings.map((finding) => ({
          severity: finding.severity,
          category: finding.category,
          filePath: finding.filePath,
          title: finding.title,
        })),
        summary: analysis?.summary ?? null,
      };
    }),
  );

  const summary = aggregateAnalyticsData(records, { rangeDays: 30 });

  return (
    <AnalyticsContent
      user={{
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
      }}
      data={{
        records: records.map((record) => ({
          ...record,
          decision: decisionFor(record.findings),
          categories: Array.from(new Set(record.findings.map((finding) => finding.category).filter(Boolean))).slice(0, 3),
        })),
        summary,
      }}
      repositories={githubResult.ok ? githubResult.data.repositories : []}
      selectedRepository={context.selectedRepository}
    />
  );
}
