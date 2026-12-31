import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getAppUrl, getStripe } from "@/lib/stripe";
import { clearStripeCustomer } from "@/lib/stripeCustomer";
import { isStripeResourceMissing } from "@/lib/stripeErrors";
import { getProfile, updateProfile } from "@/lib/store";

const NO_CUSTOMER_MESSAGE = "No Stripe customer is linked to this account yet. Choose a plan to subscribe.";

/**
 * POST /api/billing/portal
 * Opens the Stripe customer portal so a signed-in user can manage or cancel
 * the subscription. Works with test and live Stripe keys.
 * If the saved Stripe customer was deleted in Stripe, the stale id is cleared and
 * the user is treated as having no customer.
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
    if (customerId) {
      // Check that the saved customer still exists in Stripe.
      try {
        const customer = await stripe.customers.retrieve(customerId);
        if ((customer as { deleted?: boolean }).deleted) customerId = "";
      } catch (e) {
        if (!isStripeResourceMissing(e)) throw e;
        customerId = "";
      }
      if (!customerId) {
        await clearStripeCustomer(user.id);
      }
    }
    if (!customerId && user.email) {
      const existing = await stripe.customers.list({ email: user.email, limit: 1 });
      customerId = existing.data[0]?.id;
      if (customerId) await updateProfile(user.id, { stripeCustomerId: customerId });
    }
    if (!customerId) {
      return NextResponse.json({ error: NO_CUSTOMER_MESSAGE }, { status: 404 });
    }
    const origin = getAppUrl(new URL(request.url).origin);
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/pricing`,
    });
    return NextResponse.json({ configured: true, url: portal.url });
  } catch (e) {
    if (isStripeResourceMissing(e)) {
      // The customer was deleted in Stripe after the check above: clear the stale id.
      try {
        await clearStripeCustomer(user.id);
      } catch (clearError) {
        console.warn("Could not clear the stale Stripe customer id", clearError);
      }
      return NextResponse.json({ error: NO_CUSTOMER_MESSAGE }, { status: 404 });
    }
    console.error("Stripe portal failed", e);
    const message = e instanceof Error ? e.message : "Unknown Stripe error";
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}
