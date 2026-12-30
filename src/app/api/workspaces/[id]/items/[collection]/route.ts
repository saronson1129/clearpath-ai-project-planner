import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { recalcWorkspace, upsertItem } from "@/lib/store";
import { COLLECTIONS, normalizeTask, type Collection, type Task } from "@/lib/types";

type Ctx = { params: Promise<{ id: string; collection: string }> };

export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id, collection } = await params;
  if (!COLLECTIONS.includes(collection as Collection)) {
    return NextResponse.json({ error: "Unknown collection" }, { status: 404 });
  }
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  try {
    let payload = body;
    if (collection === "tasks") {
      // New tasks without baseline dates get them stamped when a baseline exists
      payload = normalizeTask(body as unknown as Partial<Task> & { id: string }) as unknown as Record<string, unknown>;
    }
    const item = await upsertItem(user.id, id, collection as Collection, payload);
    if (!item) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
    // The scheduling engine recalculates all downstream dates after a task change
    const workspace = collection === "tasks" ? await recalcWorkspace(user.id, id) : null;
    const fresh = workspace ? workspace.tasks.find((t) => t.id === item.id) : null;
    return NextResponse.json({ item: fresh || item, workspace });
  } catch (e) {
    console.error("upsertItem failed", e);
    return NextResponse.json({ error: "Could not save the item. Check the database schema." }, { status: 500 });
  }
}
