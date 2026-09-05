import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { getStripe } from "@/lib/billing/stripe";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const { user } = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ error: "billing_not_configured" }, { status: 503 });
  const supabase = await createClient();
  const { data: subscription } = await supabase
    .from("billing_subscriptions")
    .select("customer_id")
    .eq("user_id", user.id)
    .not("customer_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!subscription?.customer_id) return NextResponse.json({ error: "billing_customer_not_found" }, { status: 404 });
  const session = await stripe.billingPortal.sessions.create({
    customer: subscription.customer_id,
    return_url: new URL("/settings", request.url).toString(),
  });

  return NextResponse.json({ url: session.url });
}
