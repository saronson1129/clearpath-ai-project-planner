import { NextResponse } from "next/server";
import {
  FOLLOW_UP_ANSWER,
  askBenefitsAi,
  createRateLimiter,
  isOutOfScope,
  validateAiQuestion,
} from "@/lib/benefitsAi";
import { saveBenefitsAiQuestion } from "@/lib/benefitsAiQuestions";
import { sendBenefitsQuestionEmail } from "@/lib/benefitsEmail";

/** In-memory per-IP limiter: 10 questions per hour for each server instance. */
const limiter = createRateLimiter();

function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim() || "unknown";
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

/**
 * POST /api/benefits-ai
 * Public AI question helper for /benefits. Validates input, applies a basic
 * per-IP rate limit, answers ONLY from the approved facts (OpenAI, same key as
 * the planner), saves the question and answer to benefits_ai_questions, and
 * sends a best-effort Resend alert. A missing or failed AI call returns a
 * friendly error and saves nothing. A failed email never breaks the answer.
 */
export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send the form as JSON." }, { status: 400 });
  }

  const checked = validateAiQuestion(raw);
  if (!checked.ok) {
    return NextResponse.json({ ok: false, error: checked.error }, { status: 400 });
  }
  const { name, email, question } = checked.value;

  const limit = limiter.hit(clientIp(request));
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `You have asked several questions in a short time. Please try again in about ${Math.ceil(limit.retryAfterSeconds / 60)} minutes, or send your question in the free benefits review form below.`,
      },
      { status: 429 },
    );
  }

  let answer: string;
  if (isOutOfScope(question)) {
    answer = FOLLOW_UP_ANSWER;
  } else {
    const ai = await askBenefitsAi(question);
    if (!ai.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: "The AI helper is not available right now. Please try again later, or request the free benefits review below.",
        },
        { status: 503 },
      );
    }
    answer = ai.answer;
  }

  try {
    await saveBenefitsAiQuestion({ name, email, question, answer });
  } catch (e) {
    // The visitor still gets the answer even if the save fails.
    console.error("Benefits AI question save failed", e);
  }

  // Best effort alert; never throws.
  await sendBenefitsQuestionEmail({ name, email, question, answer });

  return NextResponse.json({ ok: true, answer }, { status: 200 });
}
