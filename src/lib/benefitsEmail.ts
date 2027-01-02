/**
 * Email alerts for the /benefits page (new benefits review leads and new AI
 * helper questions), sent with the Resend HTTP API. Server-only helpers: they
 * never throw, because the lead or question is already saved and a missing key
 * or a failed email must not fail the visitor's request.
 */
import type { BenefitsLeadInput } from "./benefitsReview";

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const BENEFITS_EMAIL_DEFAULT_FROM = "ClearPath Leads <onboarding@resend.dev>";
export const BENEFITS_EMAIL_DEFAULT_TO = "clearpathsolutions14@gmail.com";
export const BENEFITS_EMAIL_TIME_ZONE = "America/New_York";

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Header-safe single line text (no line breaks). */
function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export function formatLeadTime(date: Date, timeZone: string = BENEFITS_EMAIL_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(date);
}

export type BenefitsLeadEmail = {
  subject: string;
  html: string;
  text: string;
  time: string;
};

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
  time: string;
};

/** Build the subject, HTML body and text body for a new lead. */
export function buildBenefitsLeadEmail(lead: BenefitsLeadInput, now: Date = new Date()): BenefitsLeadEmail {
  const time = formatLeadTime(now);
  const subject = `New benefits review lead: ${oneLine(lead.name)} - ${oneLine(lead.company)}`;

  const rows: { label: string; value: string }[] = [
    { label: "Name", value: lead.name },
    { label: "Company", value: lead.company },
    { label: "Work email", value: lead.email },
    { label: "Phone", value: lead.phone },
    { label: "Number of employees", value: String(lead.employees) },
  ];
  if (lead.message) rows.push({ label: "Message", value: lead.message });
  rows.push({ label: "Time", value: `${time} (America/New_York)` });

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f2c27;line-height:1.5">',
    '<h2 style="margin:0 0 12px;font-size:18px;color:#0b6f56">New benefits review lead</h2>',
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse">',
    ...rows.map(
      (r) =>
        `<tr><td style="padding:4px 16px 4px 0;font-weight:bold;vertical-align:top;white-space:nowrap">${escapeHtml(r.label)}</td>` +
        `<td style="padding:4px 0;vertical-align:top">${escapeHtml(r.value).replace(/\r?\n/g, "<br>")}</td></tr>`,
    ),
    "</table>",
    '<p style="margin:16px 0 0;color:#5b706b">Sent from the ClearPath /benefits form. Source: benefits-review.</p>',
    "</div>",
  ].join("\n");

  const text = [
    "New benefits review lead",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    "Sent from the ClearPath /benefits form. Source: benefits-review.",
  ].join("\n");

  return { subject, html, text, time };
}

export type BenefitsAiQuestionEmailInput = {
  name: string;
  email: string;
  question: string;
  answer: string;
};

/** Build the subject, HTML body and text body for a new AI helper question. */
export function buildBenefitsQuestionEmail(
  item: BenefitsAiQuestionEmailInput,
  now: Date = new Date(),
): EmailContent {
  const time = formatLeadTime(now);
  const subject = `New benefits AI question: ${oneLine(item.name)}`;

  const rows: { label: string; value: string }[] = [
    { label: "Name", value: item.name },
    { label: "Work email", value: item.email },
    { label: "Question", value: item.question },
    { label: "AI answer", value: item.answer },
    { label: "Time", value: `${time} (America/New_York)` },
  ];

  const html = [
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#0f2c27;line-height:1.5">',
    '<h2 style="margin:0 0 12px;font-size:18px;color:#0b6f56">New benefits AI question</h2>',
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse">',
    ...rows.map(
      (r) =>
        `<tr><td style="padding:4px 16px 4px 0;font-weight:bold;vertical-align:top;white-space:nowrap">${escapeHtml(r.label)}</td>` +
        `<td style="padding:4px 0;vertical-align:top">${escapeHtml(r.value).replace(/\r?\n/g, "<br>")}</td></tr>`,
    ),
    "</table>",
    '<p style="margin:16px 0 0;color:#5b706b">Sent from the ClearPath /benefits AI helper. Source: benefits-ai.</p>',
    "</div>",
  ].join("\n");

  const text = [
    "New benefits AI question",
    "",
    ...rows.map((r) => `${r.label}: ${r.value}`),
    "",
    "Sent from the ClearPath /benefits AI helper. Source: benefits-ai.",
  ].join("\n");

  return { subject, html, text, time };
}

export type SendBenefitsEmailDeps = {
  /** undefined uses process.env.RESEND_API_KEY; null or "" forces the missing-key path. */
  apiKey?: string | null;
  from?: string;
  to?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  log?: (message: string, error?: unknown) => void;
};

export type SendBenefitsEmailResult = { sent: true } | { sent: false; reason: "missing-key" | "send-failed" };

/** Shared Resend send. Never throws. */
async function sendWithResend(
  content: { subject: string; html: string; text: string },
  label: string,
  deps: SendBenefitsEmailDeps,
): Promise<SendBenefitsEmailResult> {
  const log = deps.log ?? ((message: string, error?: unknown) => console.error(message, error));
  const apiKey = deps.apiKey === undefined ? process.env.RESEND_API_KEY : deps.apiKey;
  if (!apiKey) {
    log(`${label} not sent: RESEND_API_KEY is missing.`);
    return { sent: false, reason: "missing-key" };
  }
  const from = deps.from || process.env.RESEND_FROM || BENEFITS_EMAIL_DEFAULT_FROM;
  const to = deps.to || process.env.RESEND_TO || BENEFITS_EMAIL_DEFAULT_TO;
  const fetchImpl = deps.fetchImpl ?? fetch;

  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject: content.subject, html: content.html, text: content.text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log(`${label} failed with HTTP ${res.status}: ${detail.slice(0, 500)}`);
      return { sent: false, reason: "send-failed" };
    }
    return { sent: true };
  } catch (error) {
    log(`${label} failed with a network or runtime error.`, error);
    return { sent: false, reason: "send-failed" };
  }
}

/**
 * Send the new lead alert with Resend. Never throws.
 * If the key is missing or the request fails, the error is logged and the
 * result says the email was not sent.
 */
export async function sendBenefitsLeadEmail(
  lead: BenefitsLeadInput,
  deps: SendBenefitsEmailDeps = {},
): Promise<SendBenefitsEmailResult> {
  const content = buildBenefitsLeadEmail(lead, deps.now ?? new Date());
  return sendWithResend(content, "Benefits lead email", deps);
}

/** Send the new AI question alert with Resend. Never throws. */
export async function sendBenefitsQuestionEmail(
  item: BenefitsAiQuestionEmailInput,
  deps: SendBenefitsEmailDeps = {},
): Promise<SendBenefitsEmailResult> {
  const content = buildBenefitsQuestionEmail(item, deps.now ?? new Date());
  return sendWithResend(content, "Benefits question email", deps);
}
