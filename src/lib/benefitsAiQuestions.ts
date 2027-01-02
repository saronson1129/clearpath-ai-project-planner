/**
 * Benefits AI helper questions: server-only writes with the Supabase service role.
 * The benefits_ai_questions table has row level security on and no policies,
 * so browsers cannot read it. Never import this file from a client component.
 */
import { serviceClient, serviceKey } from "./serviceDb";
import { BENEFITS_AI_SOURCE } from "./benefitsAi";

export type BenefitsAiQuestionRow = {
  name: string;
  email: string;
  question: string;
  answer: string;
};

export async function saveBenefitsAiQuestion(row: BenefitsAiQuestionRow): Promise<void> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !serviceKey()) {
    throw new Error(
      "Supabase service role is not set up. Benefits AI questions need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
    );
  }
  const { error } = await serviceClient()
    .from("benefits_ai_questions")
    .insert({
      name: row.name,
      email: row.email,
      question: row.question,
      answer: row.answer,
      source: BENEFITS_AI_SOURCE,
    });
  if (error) throw error;
}
