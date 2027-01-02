import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BENEFITS_EMAIL_DEFAULT_FROM,
  BENEFITS_EMAIL_DEFAULT_TO,
  RESEND_ENDPOINT,
  buildBenefitsLeadEmail,
  escapeHtml,
  formatLeadTime,
  sendBenefitsLeadEmail,
} from "./benefitsEmail";
import type { BenefitsLeadInput } from "./benefitsReview";

const lead: BenefitsLeadInput = {
  name: "Sam Taylor",
  company: "Sunshine Cafe",
  email: "sam@example.com",
  phone: "(352) 724-5025",
  employees: 24,
  message: "Please send the census form.",
  source: "benefits-review",
};

const when = new Date("2027-01-02T15:30:00Z"); // 10:30 AM EST

test("escapeHtml escapes the five HTML special characters", () => {
  assert.equal(escapeHtml(`<script>alert("x" & 'y')</script>`), "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;");
  assert.equal(escapeHtml("Plain text"), "Plain text");
});

test("time is formatted in America/New_York", () => {
  const s = formatLeadTime(when);
  assert.match(s, /Jan 2, 2027/);
  assert.match(s, /10:30/);
  assert.match(s, /EST/);
});

test("email has subject, text fields and escaped HTML", () => {
  const evil: BenefitsLeadInput = {
    ...lead,
    name: `Sam <b>"Taylor"</b>`,
    company: "Tom & Jerry's <Cafe>",
    message: "Line one\nLine two <img src=x onerror=alert(1)>",
  };
  const email = buildBenefitsLeadEmail(evil, when);
  assert.equal(email.subject, `New benefits review lead: Sam <b>"Taylor"</b> - Tom & Jerry's <Cafe>`);
  // Text body keeps the raw values
  assert.match(email.text, /Name: Sam <b>"Taylor"<\/b>/);
  assert.match(email.text, /Company: Tom & Jerry's <Cafe>/);
  assert.match(email.text, /Work email: sam@example.com/);
  assert.match(email.text, /Phone: \(352\) 724-5025/);
  assert.match(email.text, /Number of employees: 24/);
  assert.match(email.text, /Message: Line one\nLine two/);
  assert.match(email.text, /America\/New_York/);
  // HTML body escapes them and turns newlines into breaks
  assert.ok(!email.html.includes("<b>"));
  assert.ok(!email.html.includes("<Cafe>"));
  assert.ok(!email.html.includes("<img"));
  assert.ok(email.html.includes("Sam &lt;b&gt;&quot;Taylor&quot;&lt;/b&gt;"));
  assert.ok(email.html.includes("Tom &amp; Jerry&#39;s &lt;Cafe&gt;"));
  assert.ok(email.html.includes("Line one<br>Line two &lt;img src=x onerror=alert(1)&gt;"));
});

test("message row is left out when there is no message", () => {
  const email = buildBenefitsLeadEmail({ ...lead, message: null }, when);
  assert.ok(!email.text.includes("Message:"));
  assert.ok(!email.html.includes("Message"));
});

test("sendBenefitsLeadEmail posts to Resend when the key is present", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ id: "abc" }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await sendBenefitsLeadEmail(lead, { apiKey: "re_test_key", fetchImpl: fakeFetch, now: when });
  assert.deepEqual(r, { sent: true });
  assert.equal(calls.length, 1);
  const called = calls[0];
  assert.equal(called.url, RESEND_ENDPOINT);
  assert.equal(called.init.method, "POST");
  const headers = called.init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer re_test_key");
  assert.equal(headers["Content-Type"], "application/json");
  const body = JSON.parse(String(called.init.body));
  assert.equal(body.from, BENEFITS_EMAIL_DEFAULT_FROM);
  assert.deepEqual(body.to, [BENEFITS_EMAIL_DEFAULT_TO]);
  assert.equal(body.subject, "New benefits review lead: Sam Taylor - Sunshine Cafe");
  assert.match(body.text, /Number of employees: 24/);
  assert.match(body.html, /Sunshine Cafe/);
});

test("RESEND_FROM and RESEND_TO override the defaults", async () => {
  const bodies: Record<string, unknown>[] = [];
  const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  await sendBenefitsLeadEmail(lead, {
    apiKey: "re_test_key",
    from: "Leads <leads@example.com>",
    to: "other@example.com",
    fetchImpl: fakeFetch,
    now: when,
  });
  assert.equal(bodies.length, 1);
  const body = bodies[0];
  assert.equal(body.from, "Leads <leads@example.com>");
  assert.deepEqual(body.to, ["other@example.com"]);
});

test("missing key skips the request, logs, and does not throw", async () => {
  let called = false;
  const fakeFetch = (async () => {
    called = true;
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  const logs: string[] = [];
  const r = await sendBenefitsLeadEmail(lead, {
    apiKey: "",
    fetchImpl: fakeFetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(r, { sent: false, reason: "missing-key" });
  assert.equal(called, false);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /RESEND_API_KEY is missing/);
});

test("a Resend error response is logged and does not throw", async () => {
  const fakeFetch = (async () => new Response("invalid from address", { status: 422 })) as unknown as typeof fetch;
  const logs: string[] = [];
  const r = await sendBenefitsLeadEmail(lead, {
    apiKey: "re_test_key",
    fetchImpl: fakeFetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(r, { sent: false, reason: "send-failed" });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /HTTP 422/);
});

test("a network error is logged and does not throw", async () => {
  const fakeFetch = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;
  const logs: string[] = [];
  const r = await sendBenefitsLeadEmail(lead, {
    apiKey: "re_test_key",
    fetchImpl: fakeFetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(r, { sent: false, reason: "send-failed" });
  assert.equal(logs.length, 1);
});
