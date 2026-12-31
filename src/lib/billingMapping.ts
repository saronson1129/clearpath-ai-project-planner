import { isPaidPlan, PAID_PLANS, type PaidPlan } from "./planAccess";

/**
 * Maps Stripe prices and checkout plan names to ClearPath plans.
 * Pure module. The price IDs come from the environment (see PAYMENTS.md).
 */

export const PLAN_PRICE_ENV: Record<PaidPlan, string> = {
  starter: "STRIPE_PRICE_ID_STARTER",
  pro: "STRIPE_PRICE_ID",
  team: "STRIPE_PRICE_ID_TEAM",
};

export const PLAN_PRICES_USD: Record<PaidPlan, number> = {
  starter: 19,
  pro: 49,
  team: 99,
};

type EnvLike = Record<string, string | undefined>;

export function priceIdForPlan(plan: PaidPlan, env: EnvLike = process.env): string | undefined {
  const raw = env[PLAN_PRICE_ENV[plan]];
  const trimmed = raw?.trim();
  return trimmed || undefined;
}

/** Price ID -> paid plan. Returns null for an unknown or missing price ID. */
export function planForPriceId(priceId: string | null | undefined, env: EnvLike = process.env): PaidPlan | null {
  const id = priceId?.trim();
  if (!id) return null;
  for (const plan of PAID_PLANS) {
    if (priceIdForPlan(plan, env) === id) return plan;
  }
  return null;
}

/** Price ID first, then the plan saved in the subscription or session metadata. */
export function planForSubscriptionPrice(
  priceId: string | null | undefined,
  metadataPlan?: string | null,
  env: EnvLike = process.env,
): PaidPlan | null {
  return planForPriceId(priceId, env) || (isPaidPlan(metadataPlan) ? metadataPlan : null);
}

type SubscriptionLike = {
  items?: { data?: Array<{ price?: { id?: string } | null }> };
};

/** First subscription item price ID, or undefined. */
export function subscriptionPriceId(sub: SubscriptionLike | null | undefined): string | undefined {
  return sub?.items?.data?.[0]?.price?.id || undefined;
}

/** Session plan name -> paid plan. Rejects unknown names. */
export function planForCheckoutName(value: unknown): PaidPlan | null {
  return isPaidPlan(value) ? value : null;
}
