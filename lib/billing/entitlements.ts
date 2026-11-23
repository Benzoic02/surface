import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/server";
import { BILLING_PLANS, getPlanDefinition, isSubscriptionEntitled, type BillingPlan, type BillingInterval, type SubscriptionStatus } from "@/lib/billing/plans";

export type BillingSnapshot = {
  plan: BillingPlan;
  status: SubscriptionStatus;
  interval: BillingInterval | null;
  seats: number;
  currentPeriodEnd: string | null;
  customerId: string | null;
  usage: number;
  usagePeriodStart: string;
  usagePeriodEnd: string;
};

function monthStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

function nextMonthStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
}

export async function getBillingSnapshot(userId: string, options?: { useAdmin?: boolean }): Promise<BillingSnapshot> {
  const supabase = options?.useAdmin ? createAdminClient() : await createClient();
  const { data: subscription, error: subscriptionError } = await supabase
    .from("billing_subscriptions")
    .select("plan,status,interval,seats,current_period_start,current_period_end,customer_id")
    .eq("user_id", userId)
    .in("status", ["active", "trialing", "past_due", "canceled", "incomplete", "unpaid"])
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (subscriptionError) {
    throw new Error("Subscription entitlement lookup failed");
  }

  const status = (subscription?.status ?? "unknown") as SubscriptionStatus;
  const plan = subscription && isSubscriptionEntitled(status) ? (subscription.plan as BillingPlan) : "free";
  const usagePeriodStart = subscription && isSubscriptionEntitled(status) && subscription.current_period_start
    ? subscription.current_period_start.slice(0, 10)
    : monthStart();
  const usagePeriodEnd = subscription && isSubscriptionEntitled(status) && subscription.current_period_end
    ? subscription.current_period_end
    : nextMonthStart();
  const { count, error: usageError } = await supabase
    .from("billing_monitored_prs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("billing_period_start", usagePeriodStart);

  if (usageError) {
    throw new Error("Billing usage lookup failed");
  }

  return {
    plan,
    status,
    interval: (subscription?.interval as BillingInterval | null) ?? null,
    seats: Math.max(1, Number(subscription?.seats ?? 1)),
    currentPeriodEnd: subscription?.current_period_end ?? null,
    customerId: subscription?.customer_id ?? null,
    usage: count ?? 0,
    usagePeriodStart,
    usagePeriodEnd,
  };
}

export async function claimMonitoredPullRequest(input: {
  userId: string;
  repositoryFullName: string;
  pullRequestNumber: number;
}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("claim_monitored_pr", {
    p_user_id: input.userId,
    p_repository_full_name: input.repositoryFullName,
    p_pull_request_number: input.pullRequestNumber,
  });

  if (error) {
    return { ok: false as const, reason: "billing_unavailable" as const };
  }

  return { ok: Boolean(data) as boolean, reason: Boolean(data) ? null : "limit_reached" as const };
}

export function getUsageLabel(snapshot: BillingSnapshot) {
  const plan = getPlanDefinition(snapshot.plan);
  return plan.prMonitoringLimit === null
    ? "∞ Unlimited PR monitoring"
    : `${snapshot.usage} / ${plan.prMonitoringLimit} PRs monitored`;
}

export function getRemainingRepositoryCount(snapshot: BillingSnapshot, currentCount: number) {
  const limit = BILLING_PLANS[snapshot.plan].repositoryLimit;
  return limit === null ? null : Math.max(0, limit - currentCount);
}
