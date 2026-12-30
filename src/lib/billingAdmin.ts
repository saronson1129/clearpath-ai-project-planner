import type Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfigured } from "./env";
import { readDemoDb, writeDemoDb } from "./demoDb";

const PRO_STATUSES = new Set(["active", "trialing"]);

/** Pro while the subscription is active or trialing. Trial/free for any other status. */
export function planForSubscriptionStatus(status: string): { plan: "trial" | "pro"; status: string } {
  if (PRO_STATUSES.has(status)) return { plan: "pro", status };
  if (status === "canceled" || status === "incomplete_expired") return { plan: "trial", status };
  return { plan: "trial", status };
}

type ProfilePatch = {
  userId?: string;
  customerId?: string;
  subscriptionId?: string;
  plan: "trial" | "pro";
  status: string;
};

/**
 * Apply a Stripe webhook event to the profile row without a user session.
 * Handles checkout.session.completed, customer.subscription.updated and
 * customer.subscription.deleted.
 */
export async function applySubscriptionEvent(event: Stripe.Event) {
  let userId: string | undefined;
  let customerId: string | undefined;
  let subscriptionId: string | undefined;
  let plan: "trial" | "pro" = "trial";
  let status = "active";

  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    userId = (s.metadata?.userId || s.client_reference_id) as string | undefined;
    customerId = typeof s.customer === "string" ? s.customer : s.customer?.id;
    subscriptionId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
    plan = "pro";
    status = "active";
  } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") {
    const sub = event.data.object as Stripe.Subscription;
    const next = planForSubscriptionStatus(sub.status);
    userId = sub.metadata?.userId;
    customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    subscriptionId = sub.id;
    plan = next.plan;
    status = next.status;
  } else if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    userId = sub.metadata?.userId;
    customerId = typeof sub.customer === "string" ? sub.customer : sub.customer?.id;
    subscriptionId = sub.id;
    plan = "trial";
    status = sub.status || "canceled";
  } else {
    return;
  }

  if (!userId && !customerId && !subscriptionId) return;
  await applyProfilePatch({ userId, customerId, subscriptionId, plan, status });
}

async function applyProfilePatch(patch: ProfilePatch) {
  const { userId, customerId, subscriptionId, plan, status } = patch;

  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const entry = Object.values(db.profiles).find(
      (p) =>
        (userId && p.id === userId) ||
        (subscriptionId && p.stripeSubscriptionId === subscriptionId) ||
        (customerId && p.stripeCustomerId === customerId),
    );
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

  let profileId = userId;
  if (!profileId) {
    const lookup = admin.from("profiles").select("id");
    const byCustomer = customerId ? await lookup.eq("stripe_customer_id", customerId).limit(1) : null;
    const rows = byCustomer?.data?.length ? byCustomer.data : null;
    let data = rows;
    if (!data && subscriptionId) {
      const bySub = await admin.from("profiles").select("id").eq("stripe_subscription_id", subscriptionId).limit(1);
      data = bySub.data;
    }
    profileId = data?.[0]?.id as string | undefined;
  }

  if (!profileId) {
    console.warn("Stripe webhook: no profile found", { customerId, subscriptionId });
    return;
  }

  const { error } = await admin
    .from("profiles")
    .update({
      plan,
      status,
      stripe_customer_id: customerId ?? null,
      stripe_subscription_id: subscriptionId ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", profileId);
  if (error) throw error;
}
