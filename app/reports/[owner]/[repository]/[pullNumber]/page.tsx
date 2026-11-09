import { redirect } from "next/navigation";
import AppShell from "@/components/layout/AppShell";
import { ReportContent } from "@/components/reports/ReportContent";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { requireRepositoryOnboarding } from "@/lib/auth/require-repository-onboarding";
import { loadReportPageData } from "@/lib/reports/data";

export default async function ReportRoutePage({
  params,
}: {
  params: Promise<{ owner: string; repository: string; pullNumber: string }>;
}) {
  const { user } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  await requireRepositoryOnboarding(user.id);
  const { owner, repository, pullNumber } = await params;
  const result = await loadReportPageData({ owner, repository, pullNumber });

  if (!result.ok) {
    return (
      <AppShell user={{ displayName: user.displayName, username: user.username, email: user.email, avatarUrl: user.avatarUrl }}>
        <div className="mx-auto flex max-w-3xl flex-col gap-6">
          <section className="rounded-[4px] border border-red-500/20 bg-bg-elevated p-8 shadow-card">
            <p className="text-caption uppercase tracking-[0.2em] text-content-muted">Report unavailable</p>
            <h1 className="mt-3 text-h2 font-semibold text-content-primary">Unable to load this pull request</h1>
            <p className="mt-3 text-body text-content-secondary">
              {result.status === 401
                ? "Your GitHub session has expired. Sign in again to analyze this pull request."
                : result.status === 404
                  ? "Pull request not found."
                  : result.status === 403
                    ? "Surface could not access this pull request. Check that you still have access to the repository."
                    : "Surface could not complete the analysis. Please try again."}
            </p>
          </section>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell user={{ displayName: user.displayName, username: user.username, email: user.email, avatarUrl: user.avatarUrl }}>
      <ReportContent initialData={result.data} />
    </AppShell>
  );
}
