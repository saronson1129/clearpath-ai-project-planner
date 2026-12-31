import { NextResponse } from "next/server";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { getPlanAccess } from "@/lib/planAccess";
import { canManageTeam, inviteDenial, seatsUsed, TEAM_SEAT_LIMIT, type TeamMemberLike } from "@/lib/teamAccess";
import { getWorkspaceActor, ownerOnlyResponse, teamPlanRequiredResponse, workspaceNotFound, type WorkspaceActor } from "@/lib/workspaceActor";
import { inviteWorkspaceMember, listWorkspaceMembers } from "@/lib/workspaceMembers";

type Ctx = { params: Promise<{ id: string }> };

type GuardResult = { actor: WorkspaceActor; response?: never } | { actor?: never; response: NextResponse };

/** Team routes: owner only, and only while the owner's Team plan is active. */
async function guardTeam(user: CurrentUser, workspaceId: string): Promise<GuardResult> {
  const actor = await getWorkspaceActor(user, workspaceId);
  if (!actor) return { response: workspaceNotFound() };
  if (actor.role !== "owner") return { response: ownerOnlyResponse() };
  if (!canManageTeam(getPlanAccess(actor.ownerProfile, new Date()), actor.role)) return { response: teamPlanRequiredResponse() };
  return { actor };
}

function publicMember(m: TeamMemberLike) {
  return {
    id: m.id,
    email: m.email,
    status: m.acceptedAt ? ("active" as const) : ("pending" as const),
    invitedAt: m.invitedAt,
    acceptedAt: m.acceptedAt || null,
  };
}

export async function GET(_req: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id } = await params;
  const g = await guardTeam(auth.user, id);
  if (g.response) return g.response;
  try {
    const members = await listWorkspaceMembers(id);
    const rows = members.map(publicMember);
    return NextResponse.json({
      ownerEmail: g.actor.ownerEmail,
      seatLimit: TEAM_SEAT_LIMIT,
      seatsUsed: seatsUsed(rows),
      members: rows,
    });
  } catch (e) {
    console.error("listWorkspaceMembers failed", e);
    return NextResponse.json({ error: "Could not load the team list. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireUser();
  if (!auth.user) return auth.response;
  const { id } = await params;
  const g = await guardTeam(auth.user, id);
  if (g.response) return g.response;
  let body: { email?: unknown } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter a valid email address.", code: "invalid_email" }, { status: 400 });
  }
  try {
    const members = await listWorkspaceMembers(id);
    // Seat count and email checks happen on the server.
    const denial = inviteDenial(members, g.actor.ownerEmail, body.email);
    if (denial) {
      const status = denial.code === "invalid_email" ? 400 : denial.code === "already_invited" ? 409 : 403;
      return NextResponse.json({ error: denial.message, code: denial.code, message: denial.message }, { status });
    }
    const created = await inviteWorkspaceMember(id, String(body.email));
    return NextResponse.json({ member: publicMember(created), seatLimit: TEAM_SEAT_LIMIT, seatsUsed: seatsUsed([...members, created]) }, { status: 201 });
  } catch (e) {
    console.error("inviteWorkspaceMember failed", e);
    return NextResponse.json({ error: "Could not invite this person. Check the database schema (supabase/schema.sql)." }, { status: 500 });
  }
}
