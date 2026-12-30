import { test } from "node:test";
import assert from "node:assert/strict";
import { stripeMode } from "./env";

function withKey(key: string | undefined, fn: () => void) {
  const old = process.env.STRIPE_SECRET_KEY;
  if (key === undefined) delete process.env.STRIPE_SECRET_KEY;
  else process.env.STRIPE_SECRET_KEY = key;
  try {
    fn();
  } finally {
    if (old === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = old;
  }
}

test("stripeMode reports live for sk_live_ and rk_live_ keys", () => {
  withKey("sk_live_example", () => assert.equal(stripeMode(), "live"));
  withKey("rk_live_example", () => assert.equal(stripeMode(), "live"));
});

test("stripeMode reports test for test keys and missing key", () => {
  withKey("sk_test_example", () => assert.equal(stripeMode(), "test"));
  withKey("rk_test_example", () => assert.equal(stripeMode(), "test"));
  withKey("", () => assert.equal(stripeMode(), "test"));
  withKey(undefined, () => assert.equal(stripeMode(), "test"));
});
