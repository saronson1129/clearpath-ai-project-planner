/**
 * Free benefits review for Florida employers: contact details, lead limits and
 * form validation. Pure module: safe for tests, client and server use.
 */

export const BENEFITS_REVIEW_EMAIL = "clearpathsolutions14@gmail.com";
export const BENEFITS_REVIEW_PHONE = "(352) 724-5025";
export const BENEFITS_REVIEW_PHONE_TEL = "+13527245025";
export const BENEFITS_SOURCE = "benefits-review";

export const BENEFITS_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  companyMin: 2,
  companyMax: 160,
  emailMax: 254,
  phoneMax: 40,
  employeesMin: 1,
  employeesMax: 1000000,
  messageMax: 4000,
} as const;

export type BenefitsLeadInput = {
  name: string;
  company: string;
  email: string;
  phone: string;
  employees: number;
  message: string | null;
  source: typeof BENEFITS_SOURCE;
};

export type BenefitsLeadValidation = { ok: true; value: BenefitsLeadInput } | { ok: false; error: string };

/** True when the text has 10 digits, or 11 digits that start with 1 (US numbers). */
export function isUsPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10) return true;
  return digits.length === 11 && digits.startsWith("1");
}

/**
 * Validate the free benefits review form on the server.
 * Required: name, company, work email, phone, number of employees. Message is optional.
 */
export function validateBenefitsLead(raw: unknown): BenefitsLeadValidation {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Send the form as a JSON object." };
  }
  const r = raw as Record<string, unknown>;

  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (name.length < BENEFITS_LIMITS.nameMin) return { ok: false, error: "Enter your name." };
  if (name.length > BENEFITS_LIMITS.nameMax) {
    return { ok: false, error: `Name must be ${BENEFITS_LIMITS.nameMax} characters or less.` };
  }

  const company = typeof r.company === "string" ? r.company.trim() : "";
  if (company.length < BENEFITS_LIMITS.companyMin) return { ok: false, error: "Enter your company name." };
  if (company.length > BENEFITS_LIMITS.companyMax) {
    return { ok: false, error: `Company must be ${BENEFITS_LIMITS.companyMax} characters or less.` };
  }

  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (!email || email.length > BENEFITS_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid work email address." };
  }

  const phone = typeof r.phone === "string" ? r.phone.trim() : "";
  if (!phone || phone.length > BENEFITS_LIMITS.phoneMax || !isUsPhone(phone)) {
    return { ok: false, error: "Enter a valid phone number with 10 digits." };
  }

  const employeesRaw =
    typeof r.employees === "number" ? r.employees : typeof r.employees === "string" ? Number(r.employees.trim()) : NaN;
  if (
    !Number.isInteger(employeesRaw) ||
    employeesRaw < BENEFITS_LIMITS.employeesMin ||
    employeesRaw > BENEFITS_LIMITS.employeesMax
  ) {
    return { ok: false, error: "Enter the number of employees as a whole number (1 or more)." };
  }

  const messageRaw = typeof r.message === "string" ? r.message.trim() : "";
  if (messageRaw.length > BENEFITS_LIMITS.messageMax) {
    return { ok: false, error: `Message must be ${BENEFITS_LIMITS.messageMax} characters or less.` };
  }

  return {
    ok: true,
    value: {
      name,
      company,
      email,
      phone,
      employees: employeesRaw,
      message: messageRaw ? messageRaw : null,
      source: BENEFITS_SOURCE,
    },
  };
}
