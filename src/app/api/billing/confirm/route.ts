import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { planForSubscriptionPrice, subscriptionPriceId } from "@/lib/billingMapping";
import { getStripe } from "@/lib/stripe";
import { updateProfile } from "@/lib/store";

/**
 * POST /api/billing/confirm { sessionId }
 * Called by the pricing page after Stripe Checkout redirects back with ?checkout=success.
 * It verifies the session with Stripe and sets the plan from the subscription price ID
 * (or the plan saved in the session metadata). The webhook keeps status in sync later.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const stripe = getStripe();
  if (!stripe) return NextResponse.json({ configured: false, note: "Stripe is not set up." });
  let body: { sessionId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body.sessionId) return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  try {
    const session = await stripe.checkout.sessions.retrieve(body.sessionId);
    const owner = (session.metadata?.userId || session.client_reference_id) as string | undefined;
    if (owner && owner !== user.id) {
      return NextResponse.json({ error: "This checkout session belongs to another user." }, { status: 403 });
    }
    const paid = session.status === "complete" && (session.payment_status === "paid" || session.payment_status === "no_payment_required");
    if (!paid) {
      return NextResponse.json({ error: "Checkout is not complete yet." }, { status: 409 });
    }
    let priceId: string | undefined;
    let metaPlan = session.metadata?.plan;
    const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
    if (session.subscription && typeof session.subscription !== "string") {
      priceId = subscriptionPriceId(session.subscription);
      metaPlan = metaPlan || session.subscription.metadata?.plan;
    } else if (subscriptionId) {
      try {
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        priceId = subscriptionPriceId(sub);
        metaPlan = metaPlan || sub.metadata?.plan;
      } catch (e) {
        console.warn("Stripe confirm: could not read the subscription for the plan", e);
      }
    }
    const plan = planForSubscriptionPrice(priceId, metaPlan) || "pro";
    await updateProfile(user.id, {
      plan,
      status: "active",
      stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
      stripeSubscriptionId: subscriptionId,
    });
    return NextResponse.json({ ok: true, plan });
  } catch (e) {
    console.error("Stripe confirm failed", e);
    return NextResponse.json({ error: "Could not verify the checkout session." }, { status: 500 });
  }
}
