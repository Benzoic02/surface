import type { BillingPlan } from "@/lib/billing/plans";

export function canMonitorPullRequest(plan: BillingPlan, monitoredCount: number, alreadyMonitored: boolean) {
  if (alreadyMonitored) return true;
  const limit = plan === "free" ? 10 : plan === "pro" ? 100 : null;
  return limit === null || monitoredCount < limit;
}

export function canMonitorRepository(plan: BillingPlan, monitoredRepositories: number, alreadyMonitored: boolean) {
  if (alreadyMonitored) return true;
  return plan !== "free" || monitoredRepositories < 1;
}

export function claimPullRequestKey(keys: Set<string>, repositoryFullName: string, pullRequestNumber: number) {
  const key = `${repositoryFullName}#${pullRequestNumber}`;
  const alreadyMonitored = keys.has(key);
  keys.add(key);
  return { alreadyMonitored, key };
}
