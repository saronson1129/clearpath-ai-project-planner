import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { PLAN_PRICE_ENV, planForCheckoutName } from "@/lib/billingMapping";
import { stripeConfigured, stripeMode } from "@/lib/env";
import { getAppUrl, getStripe, lineItemForPlan, STRIPE_SETUP_NOTE } from "@/lib/stripe";
import { getProfile, updateProfile } from "@/lib/store";

/**
 * POST /api/billing/checkout
 * Body: { plan: "starter" | "pro" | "team" }
 * Creates a Stripe Checkout session (subscription mode) for the chosen plan and returns its URL.
 * Unknown plan names are rejected with 400.
 * Plan changes for existing subscribers use the customer portal (POST /api/billing/portal).
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;

  let body: { plan?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const plan = planForCheckoutName(body.plan);
  if (!plan) {
    return NextResponse.json(
      { error: "Choose a valid plan: starter, pro or team.", code: "invalid_plan" },
      { status: 400 },
    );
  }

  if (!stripeConfigured()) {
    return NextResponse.json({ configured: false, note: STRIPE_SETUP_NOTE });
  }
  const lineItem = lineItemForPlan(plan);
  if (!lineItem) {
    return NextResponse.json(
      {
        error: `The ${plan} plan is not set up in Stripe. Add ${PLAN_PRICE_ENV[plan]} to the environment variables (Vercel or .env.local). See PAYMENTS.md.`,
        code: "plan_not_configured",
      },
      { status: 503 },
    );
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
      line_items: [lineItem],
      success_url: `${origin}/pricing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/pricing?checkout=cancel`,
      client_reference_id: user.id,
      metadata: { userId: user.id, plan },
      subscription_data: { metadata: { userId: user.id, plan } },
      allow_promotion_codes: true,
    });
    return NextResponse.json({ configured: true, url: session.url, plan, mode: stripeMode() });
  } catch (e) {
    console.error("Stripe checkout failed", e);
    const message = e instanceof Error ? e.message : "Unknown Stripe error";
    return NextResponse.json({ configured: true, error: message }, { status: 500 });
  }
}
