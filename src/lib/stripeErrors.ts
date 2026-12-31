/**
 * Small helpers for Stripe errors. Pure module: safe for tests and UI/server use.
 */

type StripeLikeError = {
  type?: unknown;
  code?: unknown;
  message?: unknown;
  raw?: { type?: unknown; code?: unknown; message?: unknown };
};

/**
 * True when Stripe says an object does not exist (for example a customer deleted in the
 * Stripe dashboard). The Stripe SDK sets code "resource_missing" and type
 * "StripeInvalidRequestError", with a message like "No such customer: 'cus_...'".
 */
export function isStripeResourceMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as StripeLikeError;
  const code = e.code ?? e.raw?.code;
  if (code === "resource_missing") return true;
  const type = e.type ?? e.raw?.type;
  const message = typeof e.message === "string" ? e.message : typeof e.raw?.message === "string" ? e.raw.message : "";
  return type === "StripeInvalidRequestError" && /no such customer/i.test(message);
}
