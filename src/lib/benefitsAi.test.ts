import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AI_LIMITS,
  APPROVED_FACTS,
  FOLLOW_UP_ANSWER,
  RATE_LIMIT,
  askBenefitsAi,
  buildSystemPrompt,
  chatCompletionsUrl,
  cleanAnswer,
  createRateLimiter,
  isOutOfScope,
  normalizeBaseUrl,
  validateAiQuestion,
} from "./benefitsAi";
import {
  BENEFITS_EMAIL_DEFAULT_FROM,
  BENEFITS_EMAIL_DEFAULT_TO,
  RESEND_ENDPOINT,
  buildBenefitsQuestionEmail,
  sendBenefitsQuestionEmail,
} from "./benefitsEmail";

const good = {
  name: "Sam Taylor",
  email: "Sam.Taylor@Example.com",
  question: "Does this replace our current health plan?",
};

const when = new Date("2027-01-02T15:30:00Z");

test("approved facts include the key page and flyer wording", () => {
  const all = APPROVED_FACTS.join("\n");
  assert.ok(all.includes("A better benefits story for your hourly team."));
  assert.ok(all.includes("Virtual urgent & primary care"));
  assert.ok(all.includes("Prescriptions: 1,000+ meds at $0 copay. 70,000+ pharmacies."));
  assert.ok(all.includes("No change to your current health plan."));
  assert.ok(all.includes("Implementation in about 5 to 8 weeks."));
  assert.ok(all.includes("ClearPath is a licensed Florida broker."));
  assert.ok(all.includes("Serving employers in Florida only."));
  assert.ok(all.includes("hospital indemnity plus virtual care, and an accident plan plus virtual care"));
  assert.ok(all.includes("Supplemental benefits only. They do not replace major medical insurance."));
});

test("system prompt carries the facts and the strict rules", () => {
  const p = buildSystemPrompt();
  assert.ok(p.includes("ONLY with the approved facts"));
  assert.ok(p.includes("2 to 4 short sentences"));
  assert.ok(p.includes("Do not add any other claim, number, carrier name, price, guarantee or medical claim"));
  assert.ok(p.includes(FOLLOW_UP_ANSWER));
  for (const fact of APPROVED_FACTS) assert.ok(p.includes(fact), `missing fact: ${fact}`);
});

test("out-of-scope guard catches price, states, eligibility, exclusions and carriers", () => {
  for (const q of [
    "How much does this cost per employee?",
    "What is the price?",
    "What is the premium?",
    "Is this available in Texas?",
    "Which states can use this?",
    "Who is eligible?",
    "Are part-time employees eligible?",
    "What are the exclusions?",
    "Can I see the plan documents?",
    "Is there a deductible?",
    "Which carrier is this?",
    "How much is the admin fee?",
  ]) {
    assert.equal(isOutOfScope(q), true, `should be out of scope: ${q}`);
  }
});

test("out-of-scope guard lets approved-fact questions through", () => {
  for (const q of [
    "Does this replace our current health plan?",
    "When can we enroll?",
    "What do employees get for prescriptions?",
    "How long does setup take?",
    "Is ClearPath licensed in Florida?",
    "How is the plan paid for?",
    "What does the free projection show?",
    "Do you serve employers outside Florida?",
  ]) {
    assert.equal(isOutOfScope(q), false, `should be in scope: ${q}`);
  }
});

test("question validation requires name, work email and a 500 character limit", () => {
  const r = validateAiQuestion({ ...good, name: "  Sam Taylor ", email: " Sam.Taylor@Example.com " });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.value.name, "Sam Taylor");
    assert.equal(r.value.email, "sam.taylor@example.com");
    assert.equal(r.value.question, good.question);
  }
  assert.equal(validateAiQuestion(null).ok, false);
  assert.equal(validateAiQuestion({ ...good, name: " " }).ok, false);
  assert.equal(validateAiQuestion({ ...good, email: "not-an-email" }).ok, false);
  assert.equal(validateAiQuestion({ ...good, question: "" }).ok, false);
  assert.equal(validateAiQuestion({ ...good, question: "   " }).ok, false);
  assert.equal(validateAiQuestion({ ...good, question: "x".repeat(AI_LIMITS.questionMax + 1) }).ok, false);
  assert.equal(validateAiQuestion({ ...good, question: "x".repeat(AI_LIMITS.questionMax) }).ok, true);
});

test("rate limiter allows 10 questions per hour per IP, then blocks", () => {
  const limiter = createRateLimiter();
  const t0 = 1_000_000;
  for (let i = 0; i < RATE_LIMIT.maxQuestions; i++) {
    assert.equal(limiter.hit("1.2.3.4", t0 + i * 1000).allowed, true);
  }
  const blocked = limiter.hit("1.2.3.4", t0 + 20_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds > 0);
  // Another IP is not affected
  assert.equal(limiter.hit("5.6.7.8", t0 + 20_000).allowed, true);
  // After one hour the window is clear again
  assert.equal(limiter.hit("1.2.3.4", t0 + RATE_LIMIT.windowMs + 60_000).allowed, true);
});

test("askBenefitsAi sends a low-temperature request with the facts and returns the answer", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(
      JSON.stringify({ choices: [{ message: { content: '  "No. It sits next to your current health plan."  ' } }] }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;

  const r = await askBenefitsAi("Does this replace our plan?", { apiKey: "sk_test", fetchImpl: fakeFetch, log: () => {} });
  assert.deepEqual(r, { ok: true, answer: "No. It sits next to your current health plan." });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.openai.com/v1/chat/completions");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer sk_test");
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.model, "gpt-4o-mini");
  assert.ok(body.temperature <= 0.2);
  assert.ok(body.max_tokens <= 200);
  assert.equal(body.messages[0].role, "system");
  assert.ok(body.messages[0].content.includes(FOLLOW_UP_ANSWER));
  assert.equal(body.messages[1].content, "Does this replace our plan?");
});

test("chat completions URL never has a double or missing slash", () => {
  assert.equal(normalizeBaseUrl(undefined), "https://api.openai.com/v1");
  assert.equal(normalizeBaseUrl("  "), "https://api.openai.com/v1");
  assert.equal(
    chatCompletionsUrl("https://generativelanguage.googleapis.com/v1beta/openai"),
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
  assert.equal(
    chatCompletionsUrl("https://generativelanguage.googleapis.com/v1beta/openai/"),
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
  assert.equal(
    chatCompletionsUrl("https://generativelanguage.googleapis.com/v1beta/openai///"),
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
  assert.equal(
    chatCompletionsUrl(" https://generativelanguage.googleapis.com/v1beta/openai/ \n"),
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
  );
});

test("askBenefitsAi uses OPENAI_BASE_URL and OPENAI_MODEL and trims spaces", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ choices: [{ message: { content: "Short answer." } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await askBenefitsAi("What do employees get?", {
    apiKey: " AQ.test-key ",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
    model: " gemini-3.1-flash-lite ",
    fetchImpl: fakeFetch,
    log: () => {},
  });
  assert.deepEqual(r, { ok: true, answer: "Short answer." });
  assert.equal(calls[0].url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  const headers = calls[0].init.headers as Record<string, string>;
  assert.equal(headers.Authorization, "Bearer AQ.test-key");
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.model, "gemini-3.1-flash-lite");
});

test("askBenefitsAi fails safely when the key is missing or the call fails", async () => {
  let called = false;
  const fakeFetch = (async () => {
    called = true;
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  const logs: string[] = [];

  const noKey = await askBenefitsAi("Does this replace our plan?", {
    apiKey: "",
    fetchImpl: fakeFetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(noKey, { ok: false, error: "not-configured" });
  assert.equal(called, false);
  assert.equal(logs.length, 1);

  const httpFail = await askBenefitsAi("Does this replace our plan?", {
    apiKey: "sk_test",
    fetchImpl: (async () => new Response("rate limited", { status: 429 })) as unknown as typeof fetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(httpFail, { ok: false, error: "ai-failed" });

  const netFail = await askBenefitsAi("Does this replace our plan?", {
    apiKey: "sk_test",
    fetchImpl: (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(netFail, { ok: false, error: "ai-failed" });
});

test("cleanAnswer trims quotes and rejects empty text", () => {
  assert.equal(cleanAnswer("  'Yes.'  "), "Yes.");
  assert.equal(cleanAnswer("   "), null);
  assert.equal(cleanAnswer(null), null);
});

const item = {
  name: "Sam <Taylor>",
  email: "sam@example.com",
  question: "How does <b>payroll</b> work?",
  answer: "The premium runs through payroll & is pre-tax.",
};

test("question email has subject, fields and escaped HTML", () => {
  const email = buildBenefitsQuestionEmail(item, when);
  assert.equal(email.subject, "New benefits AI question: Sam <Taylor>");
  assert.match(email.text, /Name: Sam <Taylor>/);
  assert.match(email.text, /Work email: sam@example.com/);
  assert.match(email.text, /Question: How does <b>payroll<\/b> work\?/);
  assert.match(email.text, /AI answer: The premium runs through payroll & is pre-tax\./);
  assert.match(email.text, /America\/New_York/);
  assert.ok(!email.html.includes("<Taylor>"));
  assert.ok(!email.html.includes("<b>"));
  assert.ok(email.html.includes("Sam &lt;Taylor&gt;"));
  assert.ok(email.html.includes("&lt;b&gt;payroll&lt;/b&gt;"));
  assert.ok(email.html.includes("payroll &amp; is pre-tax."));
});

test("sendBenefitsQuestionEmail posts to Resend and never throws", async () => {
  const calls: RequestInit[] = [];
  const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    calls.push(init ?? {});
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
  const ok = await sendBenefitsQuestionEmail(item, { apiKey: "re_test", fetchImpl: fakeFetch, now: when, log: () => {} });
  assert.deepEqual(ok, { sent: true });
  const body = JSON.parse(String(calls[0].body));
  assert.equal(body.from, BENEFITS_EMAIL_DEFAULT_FROM);
  assert.deepEqual(body.to, [BENEFITS_EMAIL_DEFAULT_TO]);
  assert.equal(body.subject, "New benefits AI question: Sam <Taylor>");

  const logs: string[] = [];
  const noKey = await sendBenefitsQuestionEmail(item, {
    apiKey: "",
    fetchImpl: fakeFetch,
    log: (m) => logs.push(m),
  });
  assert.deepEqual(noKey, { sent: false, reason: "missing-key" });
  assert.equal(logs.length, 1);
  assert.match(logs[0], /RESEND_API_KEY is missing/);
  assert.equal(String(calls[0].body).includes("undefined"), false);
  assert.equal(JSON.parse(String(calls[0].body)).to[0], BENEFITS_EMAIL_DEFAULT_TO);
  assert.equal(RESEND_ENDPOINT, "https://api.resend.com/emails");
});
