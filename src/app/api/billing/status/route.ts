import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { stripeConfigured, stripeMode } from "@/lib/env";
import { getStripe, PLANS } from "@/lib/stripe";
import { clearStripeCustomer } from "@/lib/stripeCustomer";
import { isStripeResourceMissing } from "@/lib/stripeErrors";
import { getPlanAccess } from "@/lib/planAccess";
import { getProfile } from "@/lib/store";

export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  let profile = await getProfile(user.id, user.email);
  // A customer can be deleted in the Stripe dashboard. Drop a stale id so the page
  // treats the user as having no Stripe customer. Plan and status do not change.
  const stripe = getStripe();
  if (profile.stripeCustomerId && stripe) {
    try {
      await stripe.customers.retrieve(profile.stripeCustomerId);
    } catch (e) {
      if (isStripeResourceMissing(e)) {
        try {
          await clearStripeCustomer(user.id);
        } catch (clearError) {
          console.warn("Could not clear the stale Stripe customer id", clearError);
        }
        profile = { ...profile, stripeCustomerId: undefined, stripeSubscriptionId: undefined };
      }
    }
  }
  return NextResponse.json({
    profile,
    access: getPlanAccess(profile, new Date()),
    stripeConfigured: stripeConfigured(),
    stripeMode: stripeMode(),
    plans: PLANS,
    demoMode: user.isDemo,
  });
}
