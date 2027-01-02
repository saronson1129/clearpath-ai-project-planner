/**
 * AI question helper for the /benefits page.
 * Pure module: approved facts, prompt builder, input validation, out-of-scope
 * guard, rate limiter and the OpenAI call. Server-only use for askBenefitsAi.
 */

export const BENEFITS_AI_SOURCE = "benefits-ai";
export const BENEFITS_AI_EMAIL = "clearpathsolutions14@gmail.com";

export const AI_LIMITS = {
  nameMin: 2,
  nameMax: 120,
  emailMax: 254,
  questionMin: 2,
  questionMax: 500,
} as const;

export const RATE_LIMIT = {
  maxQuestions: 10,
  windowMs: 60 * 60 * 1000,
} as const;

/** The exact approved facts. The helper must not use anything outside this list. */
export const APPROVED_FACTS: string[] = [
  // Headline and subline from the flyer and the /benefits page
  "A better benefits story for your hourly team.",
  "Supplemental benefits that work alongside your current health plan. No disruption. No wait for open enrollment.",
  // What employees get
  "Virtual urgent & primary care: $0 copay. 24/7. Ages 12 and up.",
  "Prescriptions: 1,000+ meds at $0 copay. 70,000+ pharmacies.",
  "Lab testing: 80+ screenings at $0 copay.",
  "Mental health support: Therapy, psychiatry and counseling.",
  "Care navigation: Help with bills, claims and referrals.",
  "Cash benefits: Hospital indemnity or accident plan payments.",
  // For the employer
  "No change to your current health plan.",
  "Enroll now. No need to wait for open enrollment.",
  "Pre-tax premium runs through your payroll system.",
  "Free projection: gross savings, admin fee and net savings.",
  "Implementation in about 5 to 8 weeks.",
  // Disclaimer
  "Supplemental benefits only. They do not replace major medical insurance. Plan details, exclusions and state availability are set by the plan documents. Savings figures are illustrations and depend on your payroll, enrollment and state.",
  // Extra approved facts for this helper
  "ClearPath is a licensed Florida broker.",
  "Serving employers in Florida only.",
  "Two programs are available: hospital indemnity plus virtual care, and an accident plan plus virtual care.",
  "Both programs sit next to the employer's current health plan with no change to it and no open enrollment wait.",
  "The premium is pre-tax and runs through payroll.",
  "Setup takes about 5 to 8 weeks.",
  "Implementation runs through payroll.",
  "A free projection from the employer's census shows gross savings, admin fee and net savings.",
];

/** Answer used when the question is outside the approved facts. */
export const FOLLOW_UP_ANSWER =
  "ClearPath will follow up with those details. Please send your question in the form below or request the free benefits review.";

export const AI_INTRO_TEXT =
  "AI helper: answers come from the approved program facts on this page. ClearPath will follow up for plan-specific details.";

/** True when the question asks for price, plan documents, exclusions, state availability, eligibility, or similar details. */
export function isOutOfScope(question: string): boolean {
  const q = question.toLowerCase();
  const patterns: RegExp[] = [
    // Price, cost to the employer, quote
    /\b(price|pricing|cost|costs|costing|fee|fees|premium|premiums|rate|rates|quote|how much|dollars?|\$\s?\d)/i,
    // State availability beyond Florida
    /\b(which states?|what states?|other states?|another state|all states?|state availability)\b/i,
    /\b(texas|georgia|california|new york|alabama|mississippi|louisiana|south carolina|north carolina|tennessee|arizona|ohio|nevada)\b/i,
    // Eligibility and enrollment specifics
    /\b(eligib\w*|qualif\w*|who can|who is|waiting period|pre-?existing|underwrit\w*|part-?time|full-?time|1099|seasonal|age limit)\b/i,
    // Plan documents, exclusions, coverage limits
    /\b(exclusion\w*|plan documents?|policy documents?|certificate of coverage|deductible\w*|out-of-pocket|maximum benefit|coverage limit\w*|network\w*|cancel\w*|termination|refund\w*|claim denial|appeal\w*)\b/i,
    // Carrier and plan names
    /\b(carrier|insurance company|which company|who is the plan|who is the carrier)\b/i,
  ];
  return patterns.some((re) => re.test(q));
}

export type BenefitsAiInput = {
  name: string;
  email: string;
  question: string;
};

export type BenefitsAiValidation = { ok: true; value: BenefitsAiInput } | { ok: false; error: string };

export function validateAiQuestion(raw: unknown): BenefitsAiValidation {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Send the form as a JSON object." };
  }
  const r = raw as Record<string, unknown>;

  const name = typeof r.name === "string" ? r.name.trim() : "";
  if (name.length < AI_LIMITS.nameMin) return { ok: false, error: "Enter your name." };
  if (name.length > AI_LIMITS.nameMax) return { ok: false, error: `Name must be ${AI_LIMITS.nameMax} characters or less.` };

  const email = typeof r.email === "string" ? r.email.trim().toLowerCase() : "";
  if (!email || email.length > AI_LIMITS.emailMax || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid work email address." };
  }

  const question = typeof r.question === "string" ? r.question.trim() : "";
  if (question.length < AI_LIMITS.questionMin) return { ok: false, error: "Enter your question." };
  if (question.length > AI_LIMITS.questionMax) {
    return { ok: false, error: `Your question must be ${AI_LIMITS.questionMax} characters or less.` };
  }

  return { ok: true, value: { name, email, question } };
}

/** System prompt: restricts the model to the approved facts and the short-answer rules. */
export function buildSystemPrompt(): string {
  return [
    "You are the ClearPath benefits AI helper on a Florida employer page.",
    "Answer ONLY with the approved facts below. Do not add any other claim, number, carrier name, price, guarantee or medical claim. Do not guess.",
    "Use simple English. Answer in 2 to 4 short sentences at most.",
    "If the question asks about price, cost to the employer, plan documents, exclusions, state availability other than Florida, eligibility, enrollment specifics, or anything not in the approved facts, reply with exactly this sentence and nothing else:",
    `"${FOLLOW_UP_ANSWER}"`,
    "",
    "Approved facts:",
    ...APPROVED_FACTS.map((f) => `- ${f}`),
  ].join("\n");
}

export type RateLimitStore = Map<string, number[]>;

/** Sliding-window per-IP limiter: 10 questions per hour by default. */
export function createRateLimiter(store: RateLimitStore = new Map(), opts = RATE_LIMIT) {
  return {
    hit(key: string, now: number = Date.now()): { allowed: boolean; retryAfterSeconds: number } {
      const cutoff = now - opts.windowMs;
      const recent = (store.get(key) || []).filter((t) => t > cutoff);
      if (recent.length >= opts.maxQuestions) {
        const retryAfterSeconds = Math.max(1, Math.ceil((recent[0] + opts.windowMs - now) / 1000));
        store.set(key, recent);
        return { allowed: false, retryAfterSeconds };
      }
      recent.push(now);
      store.set(key, recent);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

/**
 * Clean an OpenAI-compatible base URL: trim spaces and remove trailing slashes.
 * Falls back to OpenAI when the value is empty.
 */
export function normalizeBaseUrl(base: string | undefined | null): string {
  const cleaned = (base || "").trim().replace(/\/+$/, "");
  return cleaned || "https://api.openai.com/v1";
}

/** Build the chat completions URL without a double or missing slash. */
export function chatCompletionsUrl(base?: string | null): string {
  return `${normalizeBaseUrl(base)}/chat/completions`;
}

export type AskAiDeps = {
  /** undefined uses process.env.OPENAI_API_KEY; null or "" forces the failure path. */
  apiKey?: string | null;
  baseUrl?: string;
  model?: string;
  fetchImpl?: typeof fetch;
  log?: (message: string, error?: unknown) => void;
};

export type AskAiResult = { ok: true; answer: string } | { ok: false; error: "not-configured" | "ai-failed" };

/** Keep the model answer short and plain. Returns null when nothing usable came back. */
export function cleanAnswer(content: unknown): string | null {
  if (typeof content !== "string") return null;
  const text = content.trim().replace(/^["']+|["']+$/g, "").trim();
  if (!text) return null;
  return text.slice(0, 900);
}

/**
 * Ask the AI helper. Uses the same provider and key as the ClearPath planner:
 * OPENAI_API_KEY, optional OPENAI_BASE_URL and OPENAI_MODEL (default gpt-4o-mini).
 * Low temperature and small output limit. Never throws.
 */
export async function askBenefitsAi(question: string, deps: AskAiDeps = {}): Promise<AskAiResult> {
  const log = deps.log ?? ((message: string, error?: unknown) => console.error(message, error));
  const apiKey = (deps.apiKey === undefined ? process.env.OPENAI_API_KEY : deps.apiKey)?.trim();
  if (!apiKey) {
    log("Benefits AI helper not configured: OPENAI_API_KEY is missing.");
    return { ok: false, error: "not-configured" };
  }
  const base = normalizeBaseUrl(deps.baseUrl || process.env.OPENAI_BASE_URL);
  const model = (deps.model || process.env.OPENAI_MODEL || "gpt-4o-mini").trim();
  const fetchImpl = deps.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetchImpl(chatCompletionsUrl(base), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 160,
        messages: [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: question },
        ],
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      log(`Benefits AI call failed with HTTP ${res.status}: ${detail.slice(0, 300)}`);
      return { ok: false, error: "ai-failed" };
    }
    const data = await res.json();
    const answer = cleanAnswer(data?.choices?.[0]?.message?.content);
    if (!answer) {
      log("Benefits AI call returned an empty answer.");
      return { ok: false, error: "ai-failed" };
    }
    return { ok: true, answer };
  } catch (error) {
    log("Benefits AI call failed with a network or runtime error.", error);
    return { ok: false, error: "ai-failed" };
  } finally {
    clearTimeout(timer);
  }
}
