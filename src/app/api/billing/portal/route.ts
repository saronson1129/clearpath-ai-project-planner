import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAppUrl, getStripe } from "@/lib/stripe";
import { getProfile, updateProfile } from "@/lib/store";

/**
 * POST /api/billing/portal
 * Opens the Stripe customer portal so a signed-in user can manage or cancel
 * the Pro subscription. Works with test and live Stripe keys.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const stripe = getStripe();
  if (!stripe) {
    return NextResponse.json({ configured: false, note: "Stripe is not set up." });
  }
  try {
    const profile = await getProfile(user.id, user.email);
    let customerId = profile.stripeCustomerId;
    if (!customerId && user.email) {
      const existing = await stripe.customers.list({ email: user.email, limit: 1 });
      customerId = existing.data[0]?.id;
      if (customerId) await updateProfile(user.id, { stripeCustomerId: customerId });
    }
    if (!customerId) {
      return NextResponse.json(
        { error: "No Stripe customer is linked to this account yet. Upgrade to Pro first." },
        { status: 404 },
      );
    }
    const origin = getAppUrl(new URL(request.url).origin);
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/pricing`,
    });
    return NextResponse.json({ configured: true, url: portal.url });
  } catch (e) {
    console.error("Stripe portal failed", e);
    const message = e instanceof Error ? e.message : "Unknown Stripe error";
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}
