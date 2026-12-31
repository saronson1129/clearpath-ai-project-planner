import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";

/**
 * POST /api/billing/webhook
 * Stripe sends subscription events here (checkout.session.completed,
 * customer.subscription.created, customer.subscription.updated, customer.subscription.deleted).
 * The signature is checked with STRIPE_WEBHOOK_SECRET.
 * Live endpoint: https://clearpath-ai-project-planner.vercel.app/api/billing/webhook (see PAYMENTS.md).
 * Local test: stripe listen --forward-to localhost:3000/api/billing/webhook
 *
 * When SUPABASE_SERVICE_ROLE_KEY is set, profile rows are updated directly.
 * In local demo mode the profile is stored in .data/db.json.
 */
export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return NextResponse.json({ received: false, note: "Stripe webhook is not configured (STRIPE_SECRET_KEY / STRIPE_WEBHOOK_SECRET missing)." }, { status: 200 });
  }
  const payload = await request.text();
  const sig = request.headers.get("stripe-signature") || "";
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, sig, secret);
  } catch (e) {
    console.error("Webhook signature check failed", e);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    const { applySubscriptionEvent } = await import("@/lib/billingAdmin");
    await applySubscriptionEvent(event, stripe);
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("Webhook handling failed", e);
    return NextResponse.json({ error: "Webhook handler failed" }, { status: 500 });
  }
}
