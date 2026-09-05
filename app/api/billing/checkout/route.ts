import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getPriceId, getPlanDefinition, type BillingInterval, type BillingPlan } from "@/lib/billing/plans";
import { getStripe } from "@/lib/billing/stripe";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { user } = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });

  let body: { plan?: unknown; interval?: unknown; seats?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }

  const plan = body.plan === "pro" || body.plan === "teams" ? body.plan : null;
  const interval = body.interval === "monthly" || body.interval === "yearly" ? body.interval : null;
  const requestedSeats = typeof body.seats === "number" && Number.isInteger(body.seats) ? body.seats : 1;
  if (!plan || !interval) return NextResponse.json({ error: "invalid_plan_or_interval" }, { status: 400 });

  const definition = getPlanDefinition(plan);
  const seats = plan === "teams" ? Math.max(definition.minimumSeats, requestedSeats) : 1;
  const priceId = getPriceId(plan, interval);
  if (!priceId) return NextResponse.json({ error: "price_not_configured" }, { status: 503 });

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("billing_subscriptions")
    .select("customer_id")
    .eq("user_id", user.id)
    .not("customer_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const customer = existing?.customer_id ?? (await stripe.customers.create({
    email: user.email ?? undefined,
    name: user.displayName,
    metadata: { surface_user_id: user.id },
  })).id;
  const origin = new URL(request.url).origin;
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    line_items: [{ price: priceId, quantity: seats }],
    allow_promotion_codes: true,
    success_url: `${origin}/settings?billing=success`,
    cancel_url: `${origin}/settings?billing=canceled`,
    metadata: { surface_user_id: user.id, plan, interval, seats: String(seats) },
    subscription_data: { metadata: { surface_user_id: user.id, plan, interval } },
  });

  return NextResponse.json({ url: session.url });
}
