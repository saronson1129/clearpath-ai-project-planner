import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isIsoDate,
  LEAD_LIMITS,
  PROPOSALPRO_EMAIL,
  PROPOSAL_PACKAGES,
  validateProposalLead,
} from "./proposalPro";

const good = {
  name: "Sam Taylor",
  email: "Sam.Taylor@Example.com",
  company: "Acme Co",
  package: "response",
  deadline: "2027-02-15",
  details: "Need a 12 page RFP response for a city transit planning project.",
};

test("ProposalPro packages match the three fixed offers", () => {
  assert.deepEqual(PROPOSAL_PACKAGES.map((p) => [p.id, p.name, p.price]), [
    ["draft", "Draft", "$49"],
    ["response", "Response", "$99"],
    ["full", "Full", "$199"],
  ]);
  assert.equal(PROPOSALPRO_EMAIL, "clearpathsolutions14@gmail.com");
});

test("valid lead is normalized", () => {
  const r = validateProposalLead({ ...good, name: "  Sam Taylor ", email: " Sam.Taylor@Example.com " });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.name, "Sam Taylor");
    assert.equal(r.value.email, "sam.taylor@example.com");
    assert.equal(r.value.package, "response");
    assert.equal(r.value.company, "Acme Co");
  }
});

test("company is optional", () => {
  const r = validateProposalLead({ ...good, company: "" });
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.value.company, null);
  const missing = validateProposalLead({ ...good, company: undefined });
  assert.equal(missing.ok, true);
  if (missing.ok) assert.equal(missing.value.company, null);
});

test("required fields are refused when empty or wrong", () => {
  assert.equal(validateProposalLead(null).ok, false);
  assert.equal(validateProposalLead({ ...good, name: " " }).ok, false);
  assert.equal(validateProposalLead({ ...good, email: "not-an-email" }).ok, false);
  assert.equal(validateProposalLead({ ...good, email: "" }).ok, false);
  assert.equal(validateProposalLead({ ...good, package: "gold" }).ok, false);
  assert.equal(validateProposalLead({ ...good, deadline: "" }).ok, false);
  assert.equal(validateProposalLead({ ...good, deadline: "2027-02-30" }).ok, false);
  assert.equal(validateProposalLead({ ...good, details: "too short" }).ok, false);
});

test("length limits are enforced", () => {
  assert.equal(validateProposalLead({ ...good, name: "x".repeat(LEAD_LIMITS.nameMax + 1) }).ok, false);
  assert.equal(validateProposalLead({ ...good, company: "x".repeat(LEAD_LIMITS.companyMax + 1) }).ok, false);
  assert.equal(validateProposalLead({ ...good, details: "x".repeat(LEAD_LIMITS.detailsMax + 1) }).ok, false);
  assert.equal(validateProposalLead({ ...good, details: "x".repeat(LEAD_LIMITS.detailsMax) }).ok, true);
});

test("isIsoDate accepts real dates only", () => {
  assert.equal(isIsoDate("2027-02-15"), true);
  assert.equal(isIsoDate("2027-02-30"), false);
  assert.equal(isIsoDate("02/15/2027"), false);
  assert.equal(isIsoDate(""), false);
});
