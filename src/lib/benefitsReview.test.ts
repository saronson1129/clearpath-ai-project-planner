import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BENEFITS_LIMITS,
  BENEFITS_REVIEW_EMAIL,
  BENEFITS_REVIEW_PHONE,
  BENEFITS_REVIEW_PHONE_TEL,
  BENEFITS_SOURCE,
  isUsPhone,
  validateBenefitsLead,
} from "./benefitsReview";

const good = {
  name: "Sam Taylor",
  company: "Sunshine Cafe",
  email: "Sam.Taylor@Example.com",
  phone: "(352) 724-5025",
  employees: "24",
  message: "We have 24 hourly staff.",
};

test("benefits review contact details match the benefits contact info", () => {
  assert.equal(BENEFITS_REVIEW_EMAIL, "clearpathsolutions14@gmail.com");
  assert.equal(BENEFITS_REVIEW_PHONE, "(352) 724-5025");
  assert.equal(BENEFITS_REVIEW_PHONE_TEL, "+13527245025");
  assert.equal(BENEFITS_SOURCE, "benefits-review");
});

test("valid benefits lead is normalized", () => {
  const r = validateBenefitsLead({ ...good, name: "  Sam Taylor ", email: " Sam.Taylor@Example.com " });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.name, "Sam Taylor");
    assert.equal(r.value.email, "sam.taylor@example.com");
    assert.equal(r.value.company, "Sunshine Cafe");
    assert.equal(r.value.employees, 24);
    assert.equal(r.value.message, "We have 24 hourly staff.");
    assert.equal(r.value.source, "benefits-review");
  }
});

test("employees may be a number and message is optional", () => {
  const r = validateBenefitsLead({ ...good, employees: 12, message: "" });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.employees, 12);
    assert.equal(r.value.message, null);
  }
  const missing = validateBenefitsLead({ ...good, message: undefined });
  assert.equal(missing.ok, true);
  if (missing.ok) assert.equal(missing.value.message, null);
});

test("required fields are refused when empty or wrong", () => {
  assert.equal(validateBenefitsLead(null).ok, false);
  assert.equal(validateBenefitsLead({ ...good, name: " " }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, company: "" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, email: "not-an-email" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, phone: "" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, phone: "12345" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, employees: "0" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, employees: "2.5" }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, employees: "many" }).ok, false);
});

test("length limits are enforced", () => {
  assert.equal(validateBenefitsLead({ ...good, name: "x".repeat(BENEFITS_LIMITS.nameMax + 1) }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, company: "x".repeat(BENEFITS_LIMITS.companyMax + 1) }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, message: "x".repeat(BENEFITS_LIMITS.messageMax + 1) }).ok, false);
  assert.equal(validateBenefitsLead({ ...good, message: "x".repeat(BENEFITS_LIMITS.messageMax) }).ok, true);
});

test("isUsPhone accepts 10 digits or 11 digits starting with 1", () => {
  assert.equal(isUsPhone("(352) 724-5025"), true);
  assert.equal(isUsPhone("1-352-724-5025"), true);
  assert.equal(isUsPhone("352-724-502"), false);
  assert.equal(isUsPhone("2-352-724-5025"), false);
});
