import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteItemForActor, getWorkspaceForActor, recalcWorkspaceForActor, upsertItemForActor } from "@/lib/store";
import { canEditCollection } from "@/lib/teamAccess";
import { COLLECTIONS, normalizeTask, type Collection, type Task } from "@/lib/types";
import { actorAccess, getWorkspaceActor, memberReadOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string; collection: string; itemId: string }> };

export async function PATCH(request: Request, ctx: Ctx) {
  const { params } = ctx;
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id, collection, itemId } = await params;
  if (!COLLECTIONS.includes(collection as Collection)) {
    return NextResponse.json({ error: "Unknown collection" }, { status: 404 });
  }
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (!canEditCollection(actor.role, collection)) return memberReadOnlyResponse();
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const access = actorAccess(actor);
  const ws = await getWorkspaceForActor(access, id);
  if (!ws) return workspaceNotFound();
  const existing = (ws[collection as Collection] as unknown as Record<string, unknown>[]).find((x) => x.id === itemId);
  if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  let merged: Record<string, unknown> = { ...existing, ...body, id: itemId };
  if (collection === "tasks") {
    merged = normalizeTask(merged as unknown as Partial<Task> & { id: string }) as unknown as Record<string, unknown>;
  }
  try {
    const item = await upsertItemForActor(access, id, collection as Collection, merged);
    if (!item) return workspaceNotFound();
    const workspace = collection === "tasks" ? await recalcWorkspaceForActor(access, id) : null;
    const fresh = workspace ? workspace.tasks.find((t) => t.id === itemId) : null;
    return NextResponse.json({ item: fresh || item, workspace });
  } catch (e) {
    console.error("patchItem failed", e);
    return NextResponse.json({ error: "Could not update the item. Check the database schema." }, { status: 500 });
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { params } = ctx;
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id, collection, itemId } = await params;
  if (!COLLECTIONS.includes(collection as Collection)) {
    return NextResponse.json({ error: "Unknown collection" }, { status: 404 });
  }
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (!canEditCollection(actor.role, collection)) return memberReadOnlyResponse();
  const access = actorAccess(actor);
  const ok = await deleteItemForActor(access, id, collection as Collection, itemId);
  if (!ok) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  const workspace = collection === "tasks" ? await recalcWorkspaceForActor(access, id) : null;
  return NextResponse.json({ ok: true, workspace });
}
