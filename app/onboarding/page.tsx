import { redirect } from "next/navigation";

import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getBillingSnapshot } from "@/lib/billing/entitlements";
import { getPlanDefinition } from "@/lib/billing/plans";
import { getOnboardingRepositories } from "@/lib/github/onboarding";
import { ActivateRepository } from "@/app/onboarding/ActivateRepository";
import { DeactivateRepository } from "@/app/onboarding/DeactivateRepository";

const STATUS_MESSAGES: Record<string, string> = {
  cancelled: "Installation was cancelled. Surface still needs a GitHub App installation to continue.",
  pending_approval: "Your organization needs to approve the Surface GitHub App installation.",
  invalid_state: "The installation session expired or could not be verified. Please try again.",
  invalid_installation: "GitHub did not return a valid Surface App installation.",
  invalid_account: "The GitHub account returned by GitHub could not be verified.",
  account_identity_unavailable: "Surface couldn’t confirm the personal GitHub account used to sign in. Sign in with GitHub again, then retry.",
  installation_owned_by_another_user: "This installation is already connected to a different Surface user.",
  installation_not_registered: "Start the GitHub connection from Surface so it can securely link this installation to your account.",
  repository_limit_reached: "Your plan’s active repository limit has been reached. Suspend another repository or change the GitHub App’s repository selection.",
  verification_failed: "GitHub returned to Surface, but repository access could not be verified. Review the repositories below and retry verification.",
  wrong_github_account: "The personal GitHub account selected does not match the account you signed in with.",
  suspended: "This GitHub App installation is suspended. Restore it in GitHub before continuing.",
  install_failed: "Surface couldn’t complete installation verification. Please retry.",
  no_repositories: "The App is installed, but no repositories were granted. Select at least one repository in GitHub.",
  scope_limit: "This installation grants access to more repositories than your plan allows. Update its repository access to continue.",
  verify: "Installation received. Select a repository below to verify its access.",
  unauthenticated: "Your Surface session expired. Sign in again to continue.",
};

function manageInstallationUrl(repository: Awaited<ReturnType<typeof getOnboardingRepositories>>[number]) {
  if (repository.installationType === "Organization" && repository.installationLogin) {
    return `https://github.com/organizations/${encodeURIComponent(repository.installationLogin)}/settings/installations/${repository.installationId}`;
  }
  return `https://github.com/settings/installations/${repository.installationId}`;
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams?: Promise<{ status?: string; manage?: string }>;
}) {
  const { user } = await getCurrentUser();
  if (!user) redirect("/login");

  const query = await searchParams;
  const [repositories, billing] = await Promise.all([
    getOnboardingRepositories(user.id),
    getBillingSnapshot(user.id),
  ]);
  const hasPullRequestPermission = (permissions: Record<string, string>) =>
    permissions.pull_requests === "read" || permissions.pull_requests === "write";
  const repositoryChoicesById = new Map<number, (typeof repositories)[number]>();
  for (const repository of repositories) {
    const current = repositoryChoicesById.get(repository.githubRepositoryId);
    if (!current || (!hasPullRequestPermission(current.permissions) && hasPullRequestPermission(repository.permissions))) {
      repositoryChoicesById.set(repository.githubRepositoryId, repository);
    }
  }
  const repositoryChoices = Array.from(repositoryChoicesById.values());
  const limit = getPlanDefinition(billing.plan).repositoryLimit;
  const active = repositoryChoices.filter((repository) => repository.active);
  const hasAnyPermission = repositoryChoices.some((repository) => hasPullRequestPermission(repository.permissions));
  const installationScopeCounts = new Map<number, number>();
  for (const repository of repositories) {
    installationScopeCounts.set(repository.installationId, (installationScopeCounts.get(repository.installationId) ?? 0) + 1);
  }
  const scopeExceedsLimit = limit !== null && Array.from(installationScopeCounts.values()).some((count) => count > limit);
  const activeExceedsLimit = limit !== null && active.length > limit;
  const status = query?.status;

  if (!status && query?.manage !== "1" && active.length > 0 && !scopeExceedsLimit && !activeExceedsLimit &&
    active.every((repository) => hasPullRequestPermission(repository.permissions))) {
    redirect("/dashboard");
  }

  const statusMessage = status ? STATUS_MESSAGES[status] : null;
  const planMessage = limit === null
    ? "Your plan includes unlimited repositories."
    : `Your ${getPlanDefinition(billing.plan).name} plan includes ${limit} active ${limit === 1 ? "repository" : "repositories"}.`;
  const installUrl = "/api/github/install";
  const managementRepository = repositories[0];
  const appSettingsUrl = managementRepository
    ? manageInstallationUrl(managementRepository)
    : null;

  return (
    <main className="min-h-screen bg-bg-primary px-4 py-10 text-content-secondary sm:px-6">
      <section className="mx-auto max-w-3xl rounded-[4px] border border-border bg-bg-secondary p-6 shadow-card sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal">Get started · Repository setup</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-content-primary">Give Surface access to your code.</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-content-secondary">
          Surface needs the official GitHub App to inspect pull requests and changed files. You choose which repositories it can access; GitHub OAuth sign-in alone does not connect a repository.
        </p>
        <p className="mt-4 rounded-[4px] border border-border bg-bg-primary px-4 py-3 text-sm text-content-primary">{planMessage}</p>

        {statusMessage ? (
          <p role="status" className="mt-4 rounded-[4px] border border-teal/30 bg-teal/5 px-4 py-3 text-sm text-content-primary">
            {statusMessage}
          </p>
        ) : null}

        {active.length > 0 && !activeExceedsLimit && !scopeExceedsLimit ? (
          <div className="mt-6 rounded-[4px] border border-teal/30 bg-teal/5 p-4">
            <p className="text-sm font-semibold text-content-primary">Connected repositories</p>
            <ul className="mt-2 space-y-1 text-sm">
              {active.map((repository) => <li key={repository.githubRepositoryId}>{repository.fullName} · {repository.installationLogin}</li>)}
            </ul>
            <a href="/dashboard" className="mt-4 inline-flex rounded-[4px] bg-teal px-3 py-2 text-sm font-semibold text-black">Open Surface →</a>
          </div>
        ) : null}

        {repositories.length === 0 ? (
          <div className="mt-6 rounded-[4px] border border-border bg-bg-primary p-4">
            <h2 className="font-semibold text-content-primary">Install the Surface GitHub App</h2>
            <p className="mt-2 text-sm leading-6">
              Choose the GitHub account or organization where you want to install Surface. In GitHub, select “Only select repositories” and choose repository access within your plan limit.
            </p>
            <a href={installUrl} className="mt-4 inline-flex rounded-[4px] bg-teal px-4 py-2.5 text-sm font-semibold text-black">Connect GitHub repository →</a>
            <p className="mt-3 text-xs text-content-muted">You control access in GitHub and can change it later.</p>
          </div>
        ) : (
          <div className="mt-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold text-content-primary">Verify repository access</h2>
                <p className="mt-1 text-sm">Surface checks App permissions and repository access before connecting it.</p>
              </div>
              <div className="flex flex-wrap gap-4">
                <a href={installUrl} className="text-sm text-teal hover:text-teal/80">Add a GitHub account or organization</a>
                {appSettingsUrl ? <a href={appSettingsUrl} className="text-sm text-teal hover:text-teal/80">Manage access on GitHub</a> : null}
              </div>
            </div>
            {!hasAnyPermission || repositoryChoices.some((repository) => !hasPullRequestPermission(repository.permissions)) ? (
              <p role="alert" className="mt-4 rounded-[4px] border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-content-primary">
                The Surface GitHub App needs <strong>Pull requests: Read</strong> to inspect pull requests and changed files. Update the App permissions in GitHub, then reconnect.
              </p>
            ) : null}
            {scopeExceedsLimit ? (
              <p role="alert" className="mt-4 rounded-[4px] border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-content-primary">
                GitHub currently grants this installation access to more repositories than your plan allows. Reduce its repository selection on GitHub before continuing.
              </p>
            ) : null}
            {activeExceedsLimit ? (
              <p role="alert" className="mt-4 rounded-[4px] border border-amber-400/30 bg-amber-400/5 p-3 text-sm text-content-primary">
                Your current plan allows fewer active repositories. Suspend the ones you don’t want to keep active; their records and analysis history will be preserved. Analysis stays paused until the active count is within the plan limit.
              </p>
            ) : null}
            <ul className="mt-4 grid gap-3">
              {repositoryChoices.map((repository) => (
                <li key={`${repository.installationId}-${repository.githubRepositoryId}`} className="flex flex-wrap items-center justify-between gap-4 rounded-[4px] border border-border bg-bg-primary p-4">
                  <div>
                    <p className="font-semibold text-content-primary">{repository.fullName}</p>
                    <p className="mt-1 text-xs text-content-muted">
                      {repository.installationLogin} · {repository.isPrivate ? "Private" : "Public"} · {repository.active ? "Connected" : "Not active"}
                    </p>
                  </div>
                  {repository.active ? (
                    <div className="flex items-center gap-4">
                      <span className="text-sm text-teal">Verified</span>
                      <DeactivateRepository repositoryId={repository.githubRepositoryId} fullName={repository.fullName} />
                    </div>
                  ) : hasPullRequestPermission(repository.permissions) && !scopeExceedsLimit && !activeExceedsLimit ? (
                    <ActivateRepository repositoryId={repository.githubRepositoryId} fullName={repository.fullName} />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </main>
  );
}
