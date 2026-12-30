import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { deleteItem, getWorkspace, recalcWorkspace, upsertItem } from "@/lib/store";
import { COLLECTIONS, normalizeTask, type Collection, type Task } from "@/lib/types";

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
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const ws = await getWorkspace(user.id, id);
  if (!ws) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const existing = (ws[collection as Collection] as unknown as Record<string, unknown>[]).find((x) => x.id === itemId);
  if (!existing) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  let merged: Record<string, unknown> = { ...existing, ...body, id: itemId };
  if (collection === "tasks") {
    merged = normalizeTask(merged as unknown as Partial<Task> & { id: string }) as unknown as Record<string, unknown>;
  }
  try {
    const item = await upsertItem(user.id, id, collection as Collection, merged);
    const workspace = collection === "tasks" ? await recalcWorkspace(user.id, id) : null;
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
  const ok = await deleteItem(user.id, id, collection as Collection, itemId);
  if (!ok) return NextResponse.json({ error: "Item not found" }, { status: 404 });
  const workspace = collection === "tasks" ? await recalcWorkspace(user.id, id) : null;
  return NextResponse.json({ ok: true, workspace });
}
