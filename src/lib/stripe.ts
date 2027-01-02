import Stripe from "stripe";
import { priceIdForPlan } from "./billingMapping";
import { stripeConfigured } from "./env";
import type { PaidPlan } from "./planAccess";

export function getStripe(): Stripe | null {
  if (!stripeConfigured()) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY!);
}

/** Public site address for Stripe redirects (success, cancel, portal return). */
export function getAppUrl(requestUrl?: string): string {
  const raw =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_SITE_URL ||
    requestUrl ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

/** Price ID from the environment. When it is not set, Checkout uses the built-in $49/month USD price. */
export function getStripePriceId(): string | undefined {
  return process.env.STRIPE_PRICE_ID || process.env.STRIPE_PRO_PRICE_ID || undefined;
}

export const STRIPE_SETUP_NOTE =
  "Stripe is not set up yet. Add STRIPE_SECRET_KEY to the environment variables (Vercel or .env.local), then redeploy or restart the app. See PAYMENTS.md.";

export const PLANS = {
  trial: { name: "Free trial", price: 0, days: 14 },
  starter: { name: "Starter", price: 19, interval: "month", currency: "USD" },
  pro: { name: "Pro", price: 49, interval: "month", currency: "USD" },
  team: { name: "Team", price: 99, interval: "month", currency: "USD" },
} as const;

/* ---------- Pro price fallback (used when STRIPE_PRICE_ID is not set) ---------- */

export const PRO_PRODUCT_NAME = "ClearPath Project & Benefits Solutions Pro";
export const PRO_PRICE_CENTS = 4900;

/**
 * Checkout line item for the Pro plan.
 * Uses STRIPE_PRICE_ID when it is set. Otherwise it falls back to a price built
 * from the product name and amount: $49 USD, monthly recurring.
 */
export function proLineItem(): Stripe.Checkout.SessionCreateParams.LineItem {
  const price = getStripePriceId();
  if (price) return { price, quantity: 1 };
  return {
    quantity: 1,
    price_data: {
      currency: "usd",
      unit_amount: PRO_PRICE_CENTS,
      recurring: { interval: "month" },
      product_data: { name: PRO_PRODUCT_NAME },
    },
  };
}

/**
 * Checkout line item for a paid plan.
 * Starter uses STRIPE_PRICE_ID_STARTER, Team uses STRIPE_PRICE_ID_TEAM.
 * Pro uses STRIPE_PRICE_ID and keeps the built-in $49/month fallback when that variable is empty.
 * Returns null when the plan has no price ID in the environment.
 */
export function lineItemForPlan(plan: PaidPlan): Stripe.Checkout.SessionCreateParams.LineItem | null {
  const price = priceIdForPlan(plan);
  if (price) return { price, quantity: 1 };
  if (plan === "pro") return proLineItem();
  return null;
}
