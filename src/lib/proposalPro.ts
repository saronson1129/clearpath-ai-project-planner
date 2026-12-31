/**
 * ProposalPro service offer: packages, contact email and lead form validation.
 * Pure module: safe for tests, client and server use.
 */

export const PROPOSALPRO_EMAIL = "clearpathsolutions14@gmail.com";

export type ProposalPackageId = "draft" | "response" | "full";

export type ProposalPackage = {
  id: ProposalPackageId;
  name: string;
  price: string;
  summary: string;
  features: string[];
};

export const PROPOSAL_PACKAGES: ProposalPackage[] = [
  {
    id: "draft",
    name: "Draft",
    price: "$49",
    summary: "One document up to 5 pages: a short proposal, SOW, or section.",
    features: ["One document up to 5 pages", "One round of edits", "3 business day turnaround"],
  },
  {
    id: "response",
    name: "Response",
    price: "$99",
    summary: "Full proposal or RFP response up to 15 pages.",
    features: [
      "Full proposal or RFP response up to 15 pages",
      "Outline, executive summary, and requirements checklist",
      "Two rounds of edits",
      "5 business day turnaround",
    ],
  },
  {
    id: "full",
    name: "Full",
    price: "$199",
    summary: "Proposal plus SOW, budget summary, and risk log.",
    features: [
      "Proposal plus SOW, budget summary, and risk log",
      "Two rounds of edits",
      "One 30-minute review call",
      "7 business day turnaround",
    ],
  },
];

export const LEAD_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  emailMax: 254,
  companyMax: 160,
  detailsMin: 10,
  detailsMax: 8000,
} as const;

export type ProposalLeadInput = {
  name: string;
  email: string;
  company: string | null;
  package: ProposalPackageId;
  deadline: string;
  details: string;
};

export type LeadValidation = { ok: true; value: ProposalLeadInput } | { ok: false; error: string };

/** True for a real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function isProposalPackage(value: unknown): value is ProposalPackageId {
  return value === "draft" || value === "response" || value === "full";
}

/**
 * Validate the ProposalPro intake form on the server.
 * Required: name, work email, package, deadline, details. Company is optional.
 */
export function validateProposalLead(raw: unknown): LeadValidation {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Send the form as a JSON object." };
  }
  const r = raw as Record<string, unknown>;

  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (name.length < LEAD_LIMITS.nameMin) return { ok: false, error: "Enter your name." };
  if (name.length > LEAD_LIMITS.nameMax) return { ok: false, error: `Name must be ${LEAD_LIMITS.nameMax} characters or less.` };

  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (!email || email.length > LEAD_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid work email address." };
  }

  const companyRaw = typeof r.company === "string" ? r.company.trim() : "";
  if (companyRaw.length > LEAD_LIMITS.companyMax) {
    return { ok: false, error: `Company must be ${LEAD_LIMITS.companyMax} characters or less.` };
  }
  const company = companyRaw ? companyRaw : null;

  if (!isProposalPackage(r.package)) {
    return { ok: false, error: "Choose a package: Draft, Response, or Full." };
  }
  const pkg = r.package;

  const deadline = typeof r.deadline === "string" ? r.deadline.trim() : "";
  if (!isIsoDate(deadline)) return { ok: false, error: "Enter a target deadline (YYYY-MM-DD)." };

  const details = typeof r.details === "string" ? r.details.trim() : "";
  if (details.length < LEAD_LIMITS.detailsMin) {
    return { ok: false, error: "Add the RFP details, requirements, or a link to the document." };
  }
  if (details.length > LEAD_LIMITS.detailsMax) {
    return { ok: false, error: `Details must be ${LEAD_LIMITS.detailsMax} characters or less.` };
  }

  return { ok: true, value: { name, email, company, package: pkg, deadline, details } };
}
