import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fileExportDenial,
  getPlanAccess,
  PLAN_MESSAGES,
  planDenialBody,
  planGenerateDenial,
  toolConnectDenial,
  toolExportDenial,
  workspaceCreateDenial,
  type PlanProfile,
} from "./planAccess";
import { planForPriceId, planForSubscriptionPrice, priceIdForPlan, subscriptionPriceId } from "./billingMapping";

const NOW = new Date("2027-01-10T12:00:00.000Z");

function profile(plan: string, status: string, trialEndsAt = "2027-01-20T12:00:00.000Z"): PlanProfile {
  return { plan, status, trialEndsAt };
}

/* ---------------- Trial edges ---------------- */

test("trial is active while now is before trial_ends_at and status is trialing", () => {
  const access = getPlanAccess(profile("trial", "trialing", "2027-01-10T12:00:01.000Z"), NOW);
  assert.equal(access.active, true);
  assert.equal(access.expired, false);
  assert.equal(access.canExportFiles, true);
  assert.equal(access.canUseToolExports, true);
  assert.equal(access.canConnectTools, true);
  assert.equal(access.canCreateWorkspace, true);
  assert.equal(access.workspacesLimit, 2);
});

test("trial is expired at the exact end time", () => {
  const access = getPlanAccess(profile("trial", "trialing", "2027-01-10T12:00:00.000Z"), NOW);
  assert.equal(access.active, false);
  assert.equal(access.expired, true);
  assert.equal(access.canExportFiles, false);
  assert.equal(access.canCreateWorkspace, false);
});

test("trial is expired after the end time", () => {
  const access = getPlanAccess(profile("trial", "trialing", "2027-01-10T11:59:59.000Z"), NOW);
  assert.equal(access.expired, true);
});

test("trial with a non-trialing status is expired even before the end date", () => {
  const access = getPlanAccess(profile("trial", "canceled", "2027-02-01T00:00:00.000Z"), NOW);
  assert.equal(access.expired, true);
});

/* ---------------- Paid plans ---------------- */

test("starter is active only with status active, limit 3, no exports or tool connections", () => {
  const active = getPlanAccess(profile("starter", "active"), NOW);
  assert.equal(active.active, true);
  assert.equal(active.workspacesLimit, 3);
  assert.equal(active.canCreateWorkspace, true);
  assert.equal(active.canGeneratePlan, true);
  assert.equal(active.canExportFiles, false);
  assert.equal(active.canUseToolExports, false);
  assert.equal(active.canConnectTools, false);
  assert.equal(fileExportDenial(active)?.code, "upgrade_required");
  assert.equal(toolExportDenial(active)?.code, "upgrade_required");
  assert.equal(toolExportDenial(active)?.message, PLAN_MESSAGES.starterToolExports);
});

test("pro is active with status active, unlimited workspaces and all exports", () => {
  const access = getPlanAccess(profile("pro", "active"), NOW);
  assert.equal(access.active, true);
  assert.equal(access.workspacesLimit, null);
  assert.equal(access.canExportFiles, true);
  assert.equal(access.canUseToolExports, true);
  assert.equal(access.canConnectTools, true);
  assert.equal(fileExportDenial(access), null);
  assert.equal(toolExportDenial(access), null);
  assert.equal(toolConnectDenial(access), null);
  assert.equal(planGenerateDenial(access), null);
});

test("team matches pro: unlimited workspaces and all exports", () => {
  const access = getPlanAccess(profile("team", "active"), NOW);
  assert.equal(access.active, true);
  assert.equal(access.canExportFiles, true);
  assert.equal(access.canUseToolExports, true);
  assert.equal(access.canConnectTools, true);
  assert.equal(access.workspacesLimit, null);
  assert.equal(workspaceCreateDenial(access, 500), null);
});

test("past_due and canceled paid plans are expired for every action", () => {
  for (const status of ["past_due", "canceled", "unpaid", "incomplete_expired"]) {
    const access = getPlanAccess(profile("pro", status), NOW);
    assert.equal(access.expired, true, status);
    assert.equal(access.canCreateWorkspace, false);
    assert.equal(access.canGeneratePlan, false);
    assert.equal(access.canExportFiles, false);
    assert.equal(access.canUseToolExports, false);
    assert.equal(access.canConnectTools, false);
    assert.equal(planGenerateDenial(access)?.code, "trial_expired");
    assert.equal(fileExportDenial(access)?.code, "trial_expired");
    assert.equal(toolExportDenial(access)?.code, "trial_expired");
    assert.equal(toolConnectDenial(access)?.code, "trial_expired");
    assert.equal(workspaceCreateDenial(access, 0)?.code, "trial_expired");
    assert.equal(planDenialBody(fileExportDenial(access)!).message, PLAN_MESSAGES.trialExpired);
  }
});

/* ---------------- Workspace limits ---------------- */

test("trial allows 2 workspaces and blocks the third with workspace_limit", () => {
  const access = getPlanAccess(profile("trial", "trialing"), NOW);
  assert.equal(workspaceCreateDenial(access, 0), null);
  assert.equal(workspaceCreateDenial(access, 1), null);
  const denial = workspaceCreateDenial(access, 2);
  assert.equal(workspaceCreateDenial(access, 3)?.code, "workspace_limit");
  assert.equal(denial?.code, "workspace_limit");
  assert.equal(denial?.plan, "trial");
  assert.equal(denial?.message, PLAN_MESSAGES.workspaceLimitTrial);
});

test("starter allows 3 workspaces and blocks the fourth with workspace_limit", () => {
  const access = getPlanAccess(profile("starter", "active"), NOW);
  assert.equal(access.workspacesLimit, 3);
  assert.equal(workspaceCreateDenial(access, 2), null);
  const denial = workspaceCreateDenial(access, 3);
  assert.equal(denial?.code, "workspace_limit");
  assert.equal(denial?.plan, "starter");
  assert.equal(denial?.message, PLAN_MESSAGES.workspaceLimitStarter);
  const body = planDenialBody(denial!);
  assert.equal(body.code, "workspace_limit");
  assert.ok(body.message.length > 10);
  assert.equal(body.error, body.message);
});

test("pro and team have no workspace limit", () => {
  for (const plan of ["pro", "team"]) {
    const access = getPlanAccess(profile(plan, "active"), NOW);
    assert.equal(access.workspacesLimit, null);
    assert.equal(workspaceCreateDenial(access, 1000), null);
  }
});

/* ---------------- Exports ---------------- */

test("file and tool exports are allowed only for active trial, pro and team", () => {
  const trialActive = getPlanAccess(profile("trial", "trialing"), NOW);
  const trialExpired = getPlanAccess(profile("trial", "trialing", "2026-12-31T00:00:00.000Z"), NOW);
  const starter = getPlanAccess(profile("starter", "active"), NOW);
  const pro = getPlanAccess(profile("pro", "active"), NOW);
  const team = getPlanAccess(profile("team", "active"), NOW);
  const cases: Array<[string, ReturnType<typeof getPlanAccess>, boolean]> = [
    ["trial active", trialActive, true],
    ["trial expired", trialExpired, false],
    ["starter", starter, false],
    ["pro", pro, true],
    ["team", team, true],
  ];
  for (const [name, access, allowed] of cases) {
    assert.equal(Boolean(access.canExportFiles), allowed, `${name} file exports`);
    assert.equal(Boolean(access.canUseToolExports), allowed, `${name} tool exports`);
  }
  assert.equal(fileExportDenial(starter)?.code, "upgrade_required");
  assert.equal(fileExportDenial(starter)?.message, PLAN_MESSAGES.starterFileExports);
});

/* ---------------- Price ID -> plan mapping ---------------- */

const ENV = {
  STRIPE_PRICE_ID_STARTER: "price_starter_test",
  STRIPE_PRICE_ID: "price_pro_test",
  STRIPE_PRICE_ID_TEAM: "price_team_test",
};

test("price IDs map to starter, pro and team", () => {
  assert.equal(planForPriceId("price_starter_test", ENV), "starter");
  assert.equal(planForPriceId("price_pro_test", ENV), "pro");
  assert.equal(planForPriceId("price_team_test", ENV), "team");
});

test("unknown or missing price IDs map to null", () => {
  assert.equal(planForPriceId("price_unknown", ENV), null);
  assert.equal(planForPriceId("", ENV), null);
  assert.equal(planForPriceId(undefined, ENV), null);
  assert.equal(planForPriceId("price_pro_test", {}), null);
});

test("priceIdForPlan reads the matching env variable", () => {
  assert.equal(priceIdForPlan("starter", ENV), "price_starter_test");
  assert.equal(priceIdForPlan("pro", ENV), "price_pro_test");
  assert.equal(priceIdForPlan("team", ENV), "price_team_test");
  assert.equal(priceIdForPlan("team", {}), undefined);
});

test("planForSubscriptionPrice falls back to metadata plan, and rejects bad metadata", () => {
  assert.equal(planForSubscriptionPrice("price_team_test", "starter", ENV), "team");
  assert.equal(planForSubscriptionPrice("price_unknown", "team", ENV), "team");
  assert.equal(planForSubscriptionPrice("price_unknown", "gold", ENV), null);
  assert.equal(planForSubscriptionPrice(undefined, undefined, ENV), null);
});

test("subscriptionPriceId reads the first item price", () => {
  assert.equal(subscriptionPriceId({ items: { data: [{ price: { id: "price_team_test" } }] } }), "price_team_test");
  assert.equal(subscriptionPriceId({ items: { data: [] } }), undefined);
  assert.equal(subscriptionPriceId(null), undefined);
});
