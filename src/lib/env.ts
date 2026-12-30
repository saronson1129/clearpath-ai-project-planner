export function supabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID);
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
