import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripeConfigured, stripeMode } from "@/lib/env";
import { getAppUrl, getStripe, proLineItem, STRIPE_SETUP_NOTE } from "@/lib/stripe";
import { getProfile, updateProfile } from "@/lib/store";

/**
 * POST /api/billing/checkout
 * Creates a Stripe Checkout session (subscription mode) and returns its URL.
 * Works with test and live Stripe keys.
 * When Stripe is not configured, returns { configured: false, note } with setup steps.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  if (!stripeConfigured()) {
    return NextResponse.json({ configured: false, note: STRIPE_SETUP_NOTE });
  }
  const stripe = getStripe()!;
  try {
    const profile = await getProfile(user.id, user.email);
    let customerId = profile.stripeCustomerId;
    if (!customerId) {
      const customer = await stripe.customers.create({ email: user.email || undefined, metadata: { userId: user.id } });
      customerId = customer.id;
      await updateProfile(user.id, { stripeCustomerId: customerId });
    }
    const origin = getAppUrl(new URL(request.url).origin);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [proLineItem()],
      success_url: `${origin}/pricing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?checkout=cancel`,
      client_reference_id: user.id,
      metadata: { userId: user.id },
      subscription_data: { metadata: { userId: user.id } },
      allow_promotion_codes: true,
    });
    return NextResponse.json({ configured: true, url: session.url, mode: stripeMode() });
  } catch (e) {
    console.error("Stripe checkout failed", e);
    const message = e instanceof Error ? e.message : "Unknown Stripe error";
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}
