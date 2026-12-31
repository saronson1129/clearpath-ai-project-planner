import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { saveBaseline } from "@/lib/store";
import { getWorkspaceActor, ownerOnlyResponse, workspaceNotFound } from "@/lib/workspaceActor";

type Ctx = { params: Promise<{ id: string }> };

/** POST /api/workspaces/:id/baseline - saves the current engine dates as the project baseline. Owner only. */
export async function POST(_req: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const user = auth.user;
  const { id } = await params;
  const actor = await getWorkspaceActor(user, id);
  if (!actor) return workspaceNotFound();
  if (actor.role !== "owner") return ownerOnlyResponse();
  try {
    const ws = await saveBaseline(user.id, id);
    if (!ws) return workspaceNotFound();
    return NextResponse.json({ workspace: ws });
  } catch (e) {
    console.error("saveBaseline failed", e);
    return NextResponse.json({ error: "Could not save the baseline. Check the database schema." }, { status: 500 });
  }
}
