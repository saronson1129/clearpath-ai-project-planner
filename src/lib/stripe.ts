import Stripe from "stripe";
import { stripeConfigured } from "./env";

export function getStripe(): Stripe | null {
  if (!stripeConfigured()) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY!);
}

export const STRIPE_SETUP_NOTE =
  "Stripe is not set up yet. Add STRIPE_SECRET_KEY and STRIPE_PRICE_ID (test mode) to .env.local, restart the app, then try again. See README section 'Add Stripe keys'.";

export const PLANS = {
  trial: { name: "Free trial", price: 0, days: 14 },
  pro: { name: "Pro", price: 49, interval: "month" },
} as const;
