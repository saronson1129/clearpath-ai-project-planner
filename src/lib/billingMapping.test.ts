import { test } from "node:test";
import assert from "node:assert/strict";
import { planForCheckoutName } from "./billingMapping";
import { POST as checkoutPost } from "../app/api/billing/checkout/route";

test("checkout plan names accept starter, pro and team only", () => {
  assert.equal(planForCheckoutName("starter"), "starter");
  assert.equal(planForCheckoutName("pro"), "pro");
  assert.equal(planForCheckoutName("team"), "team");
  assert.equal(planForCheckoutName("trial"), null);
  assert.equal(planForCheckoutName("gold"), null);
  assert.equal(planForCheckoutName(""), null);
  assert.equal(planForCheckoutName(undefined), null);
  assert.equal(planForCheckoutName(49), null);
});

function callCheckout(body: unknown) {
  const request = new Request("http://localhost/api/billing/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return checkoutPost(request);
}

test("checkout route rejects an unknown plan name with 400 invalid_plan", async () => {
  const res = await callCheckout({ plan: "gold" });
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.code, "invalid_plan");
  assert.match(data.error, /starter, pro or team/);
});

test("checkout route rejects a missing plan name", async () => {
  const res = await callCheckout({});
  assert.equal(res.status, 400);
  const data = await res.json();
  assert.equal(data.code, "invalid_plan");
});

test("checkout route accepts a valid plan name when Stripe is not configured", async () => {
  const oldKey = process.env.STRIPE_SECRET_KEY;
  const oldStarter = process.env.STRIPE_PRICE_ID_STARTER;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_PRICE_ID_STARTER;
  try {
    const res = await callCheckout({ plan: "starter" });
    const data = await res.json();
    // With a Stripe key the route would open Checkout; without one it returns the setup note.
    if (res.status === 200) {
      assert.equal(data.configured, false);
      assert.ok(data.note);
    } else {
      assert.equal(res.status, 401, "signed-out users get 401 before the plan check");
    }
  } finally {
    if (oldKey === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY = oldKey;
    if (oldStarter === undefined) delete process.env.STRIPE_PRICE_ID_STARTER;
    else process.env.STRIPE_PRICE_ID_STARTER = oldStarter;
  }
});
