import type Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfigured } from "./env";
import { readDemoDb, writeDemoDb } from "./demoDb";

/** Update a profile from a Stripe event without a user session (webhook). */
export async function applySubscriptionEvent(event: Stripe.Event) {
  let userId: string | undefined;
  let customerId: string | undefined;
  let subscriptionId: string | undefined;
  let status = "active";
  let plan: "trial" | "pro" = "trial";

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    userId = (s.metadata?.userId || s.client_reference_id) as string | undefined;
    customerId = typeof s.customer === "string" ? s.customer : s.customer?.id;
    subscriptionId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    userId = sub.metadata?.userId;
    customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    subscriptionId = sub.id;
    status = sub.status;
    plan = sub.status === "active" || sub.status === "trialing" ? "pro" : "trial";
  } else {
    return;
  }

  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const entry = Object.values(db.profiles).find((p) => (customerId && p.stripeCustomerId === customerId) || (userId && p.id === userId));
    if (entry) {
      entry.plan = plan;
      entry.status = status;
      if (customerId) entry.stripeCustomerId = customerId;
      if (subscriptionId) entry.stripeSubscriptionId = subscriptionId;
      writeDemoDb(db);
    }
    return;
  }

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    console.warn("SUPABASE_SERVICE_ROLE_KEY is missing. Webhook cannot update profiles; /api/billing/confirm still works.");
    return;
  }
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey);
  const filter = userId ? `id.eq.${userId}` : `stripe_customer_id.eq.${customerId}`;
  await admin.from("profiles").update({
    plan,
    status,
    stripe_customer_id: customerId ?? null,
    stripe_subscription_id: subscriptionId ?? null,
  }).or(filter);
}
