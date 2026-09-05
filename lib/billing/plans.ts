export type BillingPlan = "free" | "pro" | "teams";
export type BillingInterval = "monthly" | "yearly";
export type SubscriptionStatus = "active" | "trialing" | "past_due" | "canceled" | "incomplete" | "unpaid" | "unknown";

export type BillingPlanDefinition = {
  key: BillingPlan;
  name: string;
  monthlyPriceCents: number;
  yearlyPriceCents: number;
  prMonitoringLimit: number | null;
  repositoryLimit: number | null;
  minimumSeats: number;
  features: string[];
};

export const BILLING_PLANS: Record<BillingPlan, BillingPlanDefinition> = {
  free: {
    key: "free",
    name: "Free",
    monthlyPriceCents: 0,
    yearlyPriceCents: 0,
    prMonitoringLimit: 10,
    repositoryLimit: 1,
    minimumSeats: 1,
    features: ["Surface intelligence", "Real-time updates", "Surface Report & Score", "Dashboard", "Review guidance", "Evidence & explanations"],
  },
  pro: {
    key: "pro",
    name: "Pro",
    monthlyPriceCents: 1000,
    yearlyPriceCents: 9600,
    prMonitoringLimit: 100,
    repositoryLimit: null,
    minimumSeats: 1,
    features: ["Everything in Free", "100 PRs monitored / month", "Unlimited repositories"],
  },
  teams: {
    key: "teams",
    name: "Teams",
    monthlyPriceCents: 2500,
    yearlyPriceCents: 24000,
    prMonitoringLimit: null,
    repositoryLimit: null,
    minimumSeats: 2,
    features: ["Everything in Pro", "∞ Unlimited PR monitoring", "Unlimited repositories", "2-user minimum", "Per-seat billing"],
  },
};

export function getPriceId(plan: Exclude<BillingPlan, "free">, interval: BillingInterval) {
  const envName = plan === "pro"
    ? interval === "monthly" ? "STRIPE_PRO_MONTHLY_PRICE_ID" : "STRIPE_PRO_YEARLY_PRICE_ID"
    : interval === "monthly" ? "STRIPE_TEAMS_MONTHLY_PRICE_ID" : "STRIPE_TEAMS_YEARLY_PRICE_ID";
  return process.env[envName] ?? null;
}

export function getPlanDefinition(plan: BillingPlan) {
  return BILLING_PLANS[plan];
}

export function getPlanFromPriceId(priceId: string | null | undefined): Exclude<BillingPlan, "free"> | null {
  if (!priceId) return null;
  if (priceId === getPriceId("pro", "monthly") || priceId === getPriceId("pro", "yearly")) return "pro";
  if (priceId === getPriceId("teams", "monthly") || priceId === getPriceId("teams", "yearly")) return "teams";
  return null;
}

export function isSubscriptionEntitled(status: SubscriptionStatus) {
  return status === "active" || status === "trialing";
}
