import Stripe from "stripe";
import { NextResponse } from "next/server";
import { getPlanFromPriceId, type BillingInterval } from "@/lib/billing/plans";
import { getStripe, getStripeWebhookSecret } from "@/lib/billing/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

function unixDate(value: number | null | undefined) {
  return value ? new Date(value * 1000).toISOString() : null;
}

async function syncSubscription(subscription: Stripe.Subscription) {
  const price = subscription.items.data[0]?.price;
  const plan = getPlanFromPriceId(price?.id);
  const userId = subscription.metadata.surface_user_id;
  if (!plan || !userId || !price) return;
  const supabase = createAdminClient();
  if (!supabase) throw new Error("Supabase service role is not configured");
  const subscriptionPeriod = subscription as Stripe.Subscription & {
    current_period_start?: number;
    current_period_end?: number;
  };

  await supabase.from("billing_subscriptions").upsert({
    user_id: userId,
    customer_id: typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id,
    stripe_subscription_id: subscription.id,
    stripe_price_id: price.id,
    plan,
    interval: (price.recurring?.interval === "year" ? "yearly" : "monthly") satisfies BillingInterval,
    status: subscription.status,
    seats: subscription.items.data[0]?.quantity ?? 1,
    current_period_start: unixDate(subscriptionPeriod.current_period_start ?? subscription.start_date),
    current_period_end: unixDate(subscriptionPeriod.current_period_end ?? subscription.ended_at),
    cancel_at_period_end: subscription.cancel_at_period_end,
  }, { onConflict: "stripe_subscription_id" });
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = getStripeWebhookSecret();
  if (!stripe || !secret) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });

  const signature = request.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "missing_signature" }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  try {
    if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      await syncSubscription(event.data.object as Stripe.Subscription);
    }

    if (event.type === "invoice.payment_failed") {
      const invoice = event.data.object as Stripe.Invoice;
      const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
      if (customerId) {
        const supabase = createAdminClient();
        if (!supabase) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
        await supabase.from("billing_subscriptions").update({ status: "past_due" }).eq("customer_id", customerId);
      }
    }
  } catch {
    return NextResponse.json({ error: "webhook_processing_failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
