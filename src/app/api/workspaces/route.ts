import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { enforcePlan } from "@/lib/planGuard";
import { generatePlanAsync } from "@/lib/planner";
import { scheduleWorkspace } from "@/lib/schedule";
import { createWorkspace, ensureConnections, listWorkspaces } from "@/lib/store";
import { listSharedWorkspaces } from "@/lib/workspaceActor";
import { normalizeCalendar, TOOL_PROVIDERS, uid, type ToolConnection, type Workspace } from "@/lib/types";
import { parsePlanInput } from "@/lib/planInput";

export async function GET() {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const workspaces = await listWorkspaces(user.id);
  // Workspaces shared with this user through a Team seat (accepted invitations only).
  const sharedWorkspaces = await listSharedWorkspaces(user);
  return NextResponse.json({ workspaces, sharedWorkspaces });
}

export async function POST(request: Request) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const denied = await enforcePlan(user, "workspace_create");
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const mode = body.mode || "generate";
  let ws: Workspace;
  if (mode === "blank") {
    ws = {
      schemaVersion: 1,
      id: uid("ws"),
      name: String(body.name || "New project").slice(0, 120),
      client: String(body.client || "Client").slice(0, 120),
      brief: String(body.brief || "").slice(0, 4000),
      startDate: typeof body.startDate === "string" && body.startDate ? body.startDate : new Date().toISOString().slice(0, 10),
      currency: String(body.currency || "USD").toUpperCase().slice(0, 3),
      createdAt: new Date().toISOString(),
      ownerId: user.id,
      methodology: String(body.methodology || "waterfall"),
      calendar: normalizeCalendar(body.calendar as never),
      team: [],
      inputLanguage: "en",
      outputLanguage: "en",
      tasks: [],
      milestones: [],
      craid: [],
      budget: [],
      stakeholders: [],
      comms: [],
      connections: TOOL_PROVIDERS.map((provider): ToolConnection => ({ id: uid("con"), provider, status: "not_connected", note: "Placeholder connection. Add API details later." })),
    };
  } else {
    const { input, error } = parsePlanInput(body, user.id);
    if (!input) return NextResponse.json({ error }, { status: 400 });
    ws = await generatePlanAsync(input);
  }
  try {
    const saved = mode === "blank" ? scheduleWorkspace(ws).workspace : ws;
    await createWorkspace(saved);
    await ensureConnections(user.id, saved);
    return NextResponse.json({ workspace: saved }, { status: 201 });
  } catch (e) {
    console.error("createWorkspace failed", e);
    return NextResponse.json({ error: "Could not save the workspace. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}
