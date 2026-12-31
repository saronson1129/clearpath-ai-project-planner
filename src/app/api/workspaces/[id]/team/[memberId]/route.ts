import { NextResponse } from "next/server";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { getPlanAccess } from "@/lib/planAccess";
import { canManageTeam, normalizeEmail } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, teamPlanRequiredResponse, workspaceNotFound, type WorkspaceActor } from "@/lib/workspaceActor";
import { listWorkspaceMembers, removeWorkspaceMember } from "@/lib/workspaceMembers";

type Ctx = { params: Promise<{ id: string; memberId: string }> };

type GuardResult = { actor: WorkspaceActor; response?: never } | { actor?: never; response: NextResponse };

async function guardTeam(user: CurrentUser, workspaceId: string): Promise<GuardResult> {
  const actor = await getWorkspaceActor(user, workspaceId);
  if (!actor) return { response: workspaceNotFound() };
  if (actor.role !== "owner") return { response: ownerOnlyResponse() };
  if (!canManageTeam(getPlanAccess(actor.ownerProfile, new Date()), actor.role)) return { response: teamPlanRequiredResponse() };
  return { actor };
}

/** Remove an active member or cancel a pending invitation. The owner can never be removed. */
export async function DELETE(_req: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id, memberId } = await params;
  const g = await guardTeam(auth.user, id);
  if (g.response) return g.response;
  try {
    const members = await listWorkspaceMembers(id);
    const target = members.find((m) => m.id === memberId);
    if (!target) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    if (target.email === normalizeEmail(g.actor.ownerEmail)) {
      return NextResponse.json(
        { error: "You cannot remove the workspace owner.", code: "cannot_remove_owner", message: "You cannot remove the workspace owner." },
        { status: 400 },
      );
    }
    const ok = await removeWorkspaceMember(id, memberId);
    if (!ok) return NextResponse.json({ error: "Member not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("removeWorkspaceMember failed", e);
    return NextResponse.json({ error: "Could not remove this person. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}
