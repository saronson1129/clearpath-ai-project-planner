import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { recalcWorkspaceForActor, upsertItemForActor } from "@/lib/store";
import { canEditCollection } from "@/lib/teamAccess";
import { COLLECTIONS, normalizeTask, type Collection, type Task } from "@/lib/types";
import { actorAccess, getWorkspaceActor, memberReadOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string; collection: string }> };

export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id, collection } = await params;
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
  try {
    const access = actorAccess(actor);
    let payload = body;
    if (collection === "tasks") {
      // New tasks without baseline dates get them stamped when a baseline exists
      payload = normalizeTask(body as unknown as Partial<Task> & { id: string }) as unknown as Record<string, unknown>;
    }
    const item = await upsertItemForActor(access, id, collection as Collection, payload);
    if (!item) return workspaceNotFound();
    // The scheduling engine recalculates all downstream dates after a task change
    const workspace = collection === "tasks" ? await recalcWorkspaceForActor(access, id) : null;
    const fresh = workspace ? workspace.tasks.find((t) => t.id === item.id) : null;
    return NextResponse.json({ item: fresh || item, workspace });
  } catch (e) {
    console.error("upsertItem failed", e);
    return NextResponse.json({ error: "Could not save the item. Check the database schema." }, { status: 500 });
  }
}
