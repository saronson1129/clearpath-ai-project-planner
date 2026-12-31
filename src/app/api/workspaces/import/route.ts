import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { importProjectFile } from "@/lib/export";
import { createWorkspace } from "@/lib/store";

/**
 * POST /api/workspaces/import
 * Body: a ClearPath project JSON file (from GET /api/workspaces/:id/export?format=json).
 * Creates a new workspace for the current user. Task IDs, dependencies, durations and
 * baselines are kept; dates are recalculated by the engine.
 */
export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const denied = await enforcePlan(user, "workspace_create");
  if (denied) return denied;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "This file is not valid JSON." }, { status: 400 });
  }
  try {
    const ws = importProjectFile(body, user.id);
    const saved = await createWorkspace(ws);
    return NextResponse.json({ workspace: saved }, { status: 201 });
  } catch (e) {
    console.error("import failed", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Import failed." }, { status: 400 });
  }
}
