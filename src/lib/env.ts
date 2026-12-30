export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Stripe is on when the secret key is set (test or live).
 * STRIPE_PRICE_ID is optional: without it, Checkout uses the built-in $49/month USD price.
 */
export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/** "live" when the secret key starts with sk_live_ or rk_live_ (restricted key), otherwise "test". */
export function stripeMode(): "live" | "test" {
  const key = process.env.STRIPE_SECRET_KEY || "";
  return key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test";
}

/** Trello is on when the shared app API key is set. Each user still connects their own account. */
export function trelloConfigured(): boolean {
  return Boolean(process.env.TRELLO_API_KEY);
}

/** True when the app runs on a hosting platform (for example Vercel), where the local file store does not work. */
export function isHosted(): boolean {
  return Boolean(process.env.VERCEL || process.env.VERCEL_ENV);
}

/**
 * True when the app is hosted but the Supabase keys are missing.
 * Local demo mode uses the .data/db.json file. Hosted mode needs Supabase.
 */
export function setupRequired(): boolean {
  return isHosted() && !supabaseConfigured();
}

export class SetupRequiredError extends Error {
  constructor() {
    super("Setup required: add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY, then redeploy. See DEPLOY.md.");
    this.name = "SetupRequiredError";
  }
}

export const DEMO_USER_ID = "demo-user";
