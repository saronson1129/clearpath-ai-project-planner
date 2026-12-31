import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { parsePlanInput } from "@/lib/planInput";
import { generatePlanAsync } from "@/lib/planner";

/**
 * POST /api/plan
 * Body: { name, client, brief, startDate, currency, durationWeeks?, methodology?,
 *         calendar?: { workingDays?, holidays? }, team?, inputLanguage?, outputLanguage? }
 * Generates a plan (not saved). The scheduling engine computes all dates.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const denied = await enforcePlan(user, "plan_generate");
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { input, error } = parsePlanInput(body, user.id);
  if (!input) return NextResponse.json({ error }, { status: 400 });
  const plan = await generatePlanAsync(input);
  return NextResponse.json({ plan });
}
