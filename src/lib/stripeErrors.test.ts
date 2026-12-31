import { test } from "node:test";
import assert from "node:assert/strict";
import { isStripeResourceMissing } from "./stripeErrors";

test("Stripe resource_missing code is detected", () => {
  assert.equal(isStripeResourceMissing({ code: "resource_missing", type: "StripeInvalidRequestError", message: "No such customer: 'cus_123'" }), true);
});

test("Stripe 'No such customer' message is detected even without a code", () => {
  assert.equal(isStripeResourceMissing({ type: "StripeInvalidRequestError", message: "No such customer: 'cus_123'" }), true);
  assert.equal(isStripeResourceMissing({ raw: { code: "resource_missing" } }), true);
});

test("other errors and empty values are not resource_missing", () => {
  assert.equal(isStripeResourceMissing({ type: "StripeCardError", code: "card_declined", message: "Your card was declined." }), false);
  assert.equal(isStripeResourceMissing({ type: "StripeInvalidRequestError", message: "Invalid API Key provided" }), false);
  assert.equal(isStripeResourceMissing(new Error("network down")), false);
  assert.equal(isStripeResourceMissing(null), false);
  assert.equal(isStripeResourceMissing(undefined), false);
  assert.equal(isStripeResourceMissing("No such customer"), false);
});
