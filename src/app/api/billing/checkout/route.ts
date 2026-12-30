import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripeConfigured } from "@/lib/env";
import { getStripe, STRIPE_SETUP_NOTE } from "@/lib/stripe";
import { getProfile, updateProfile } from "@/lib/store";

/**
 * POST /api/billing/checkout
 * Creates a Stripe Checkout session (subscription mode) and returns its URL.
 * When Stripe keys are not set, returns { configured: false, note } with setup steps.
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
    const origin = process.env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
      success_url: `${origin}/pricing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?checkout=cancel`,
      client_reference_id: user.id,
      metadata: { userId: user.id },
      allow_promotion_codes: true,
    });
    return NextResponse.json({ configured: true, url: session.url, mode: "test-or-live-per-key" });
  } catch (e) {
    console.error("Stripe checkout failed", e);
    const message = e instanceof Error ? e.message : "Unknown Stripe error";
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}
