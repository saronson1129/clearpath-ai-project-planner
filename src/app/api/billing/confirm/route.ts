import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getStripe } from "@/lib/stripe";
import { updateProfile } from "@/lib/store";

/**
 * POST /api/billing/confirm { sessionId }
 * Called by the pricing page after Stripe Checkout redirects back with ?checkout=success.
 * It verifies the session with Stripe and marks the user's plan as Pro.
 * This works without a webhook (handy for local test mode). The webhook keeps status in sync later.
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
    await updateProfile(user.id, {
      plan: "pro",
      status: "active",
      stripeCustomerId: typeof session.customer === "string" ? session.customer : session.customer?.id,
      stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : session.subscription?.id,
    });
    return NextResponse.json({ ok: true, plan: "pro" });
  } catch (e) {
    console.error("Stripe confirm failed", e);
    return NextResponse.json({ error: "Could not verify the checkout session." }, { status: 500 });
  }
}
