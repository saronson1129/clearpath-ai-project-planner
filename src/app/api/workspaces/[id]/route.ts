import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { recalcWorkspace, updateWorkspaceMeta, deleteWorkspace, ensureConnections, getWorkspace, getWorkspaceForActor, type WorkspaceMetaPatch } from "@/lib/store";
import { LANGUAGES, METHODOLOGIES, type Language, type ProjectCalendar } from "@/lib/types";
import { actorAccess, getWorkspaceActor, ownerOnlyResponse, workspaceAccessInfo, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  let ws;
  if (actor.role === "owner") {
    ws = await getWorkspace(user.id, id);
    if (!ws) return workspaceNotFound();
    await ensureConnections(user.id, ws);
  } else {
    ws = await getWorkspaceForActor(actorAccess(actor), id);
    if (!ws) return workspaceNotFound();
  }
  return NextResponse.json({ workspace: ws, access: workspaceAccessInfo(actor) });
}

export async function PATCH(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (actor.role !== "owner") return ownerOnlyResponse();
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const patch: WorkspaceMetaPatch = {};
  if (typeof body.name === "string") patch.name = body.name.slice(0, 120);
  if (typeof body.client === "string") patch.client = body.client.slice(0, 120);
  if (typeof body.brief === "string") patch.brief = body.brief.slice(0, 4000);
  if (typeof body.startDate === "string") patch.startDate = body.startDate;
  if (typeof body.currency === "string") patch.currency = body.currency.toUpperCase().slice(0, 3);
  if (typeof body.methodology === "string" && METHODOLOGIES.includes(body.methodology as never)) patch.methodology = body.methodology;
  if (body.calendar && typeof body.calendar === "object") patch.calendar = body.calendar as ProjectCalendar;
  if (Array.isArray(body.team)) patch.team = body.team.filter((x): x is string => typeof x === "string").slice(0, 20);
  if (LANGUAGES.includes(body.inputLanguage as Language)) patch.inputLanguage = body.inputLanguage as Language;
  if (LANGUAGES.includes(body.outputLanguage as Language)) patch.outputLanguage = body.outputLanguage as Language;
  if (typeof body.targetEndDate === "string") patch.targetEndDate = body.targetEndDate;
  if (typeof body.scope === "string") patch.scope = body.scope.slice(0, 1000);
  try {
    const updated = await updateWorkspaceMeta(user.id, id, patch);
    if (!updated) return workspaceNotFound();
    const ws = await recalcWorkspace(user.id, id);
    return NextResponse.json({ workspace: ws || updated });
  } catch (e) {
    console.error("updateWorkspaceMeta failed", e);
    return NextResponse.json({ error: "Could not update the workspace. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (actor.role !== "owner") return ownerOnlyResponse();
  const ok = await deleteWorkspace(user.id, id);
  if (!ok) return workspaceNotFound();
  return NextResponse.json({ ok: true });
}
