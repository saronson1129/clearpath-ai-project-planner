import { readDemoDb, writeDemoDb } from "./demoDb";
import { supabaseConfigured } from "./env";
import { createSupabaseServerClient } from "./supabase/server";

/**
 * Clear a Stripe customer id (and subscription id) that no longer exists in Stripe.
 * Plan and status stay the same. Works for the signed-in user's own profile row.
 */
export async function clearStripeCustomer(userId: string): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const cur = db.profiles[userId];
    if (!cur) return;
    delete cur.stripeCustomerId;
    delete cur.stripeSubscriptionId;
    writeDemoDb(db);
    return;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("profiles")
    .update({ stripe_customer_id: null, stripe_subscription_id: null })
    .eq("id", userId);
  if (error) throw error;
}
