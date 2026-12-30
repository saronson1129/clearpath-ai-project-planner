import Stripe from "stripe";
import { stripeConfigured } from "./env";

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
  pro: { name: "Pro", price: 49, interval: "month", currency: "USD" },
} as const;

/* ---------- Pro price fallback (used when STRIPE_PRICE_ID is not set) ---------- */

export const PRO_PRODUCT_NAME = "ClearPath AI Project Planner Pro";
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
