/**
 * Email alert for new free benefits review leads, sent with the Resend HTTP API.
 * Server-only helper called after a lead is saved. It never throws: the lead is
 * already saved, so a missing key or a failed email must not fail the form.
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

/**
 * Send the new lead alert with Resend. Never throws.
 * If the key is missing or the request fails, the error is logged and the
 * result says the email was not sent.
 */
export async function sendBenefitsLeadEmail(
  lead: BenefitsLeadInput,
  deps: SendBenefitsEmailDeps = {},
): Promise<SendBenefitsEmailResult> {
  const log = deps.log ?? ((message: string, error?: unknown) => console.error(message, error));
  const apiKey = deps.apiKey === undefined ? process.env.RESEND_API_KEY : deps.apiKey;
  if (!apiKey) {
    log("Benefits lead email not sent: RESEND_API_KEY is missing.");
    return { sent: false, reason: "missing-key" };
  }
  const from = deps.from || process.env.RESEND_FROM || BENEFITS_EMAIL_DEFAULT_FROM;
  const to = deps.to || process.env.RESEND_TO || BENEFITS_EMAIL_DEFAULT_TO;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const { subject, html, text } = buildBenefitsLeadEmail(lead, deps.now ?? new Date());

  try {
    const res = await fetchImpl(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log(`Benefits lead email failed with HTTP ${res.status}: ${detail.slice(0, 500)}`);
      return { sent: false, reason: "send-failed" };
    }
    return { sent: true };
  } catch (error) {
    log("Benefits lead email failed with a network or runtime error.", error);
    return { sent: false, reason: "send-failed" };
  }
}
