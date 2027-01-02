import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { generateOpenEnrollmentPlan, openEnrollmentWorkspace, validateOpenEnrollmentInput } from "@/lib/openEnrollment";
import { enforcePlan } from "@/lib/planGuard";
import { createWorkspace, ensureConnections } from "@/lib/store";

/**
 * POST /api/open-enrollment/save
 * Saves the generated open enrollment plan as a normal ClearPath project for the
 * signed-in user. Existing exports (MS Project XML, Trello, Monday, Asana, Jira)
 * then work on the saved project. The user's plan rules apply to workspace creation.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Send the plan details as JSON." }, { status: 400 });
  }
  const checked = validateOpenEnrollmentInput(raw);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  const generated = generateOpenEnrollmentPlan(checked.value);
  if (!generated.ok) return NextResponse.json({ error: generated.error }, { status: 400 });

  const denied = await enforcePlan(user, "workspace_create");
  if (denied) return denied;

  const ws = openEnrollmentWorkspace(generated.plan, user.id);
  try {
    await createWorkspace(ws);
    await ensureConnections(user.id, ws);
    return NextResponse.json({ workspace: ws }, { status: 201 });
  } catch (e) {
    console.error("open enrollment save failed", e);
    return NextResponse.json({ error: "Could not save the plan. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}
