/**
 * Workspace team members (shared workspaces). Server only.
 *
 * Hosted mode uses the Supabase table workspace_members through the service role key.
 * The table has row level security on and no user policies, so browsers cannot read or
 * change it. Local demo mode stores rows in .data/db.json.
 */
import { readDemoDb, writeDemoDb, type DemoWorkspaceMember } from "./demoDb";
import { supabaseConfigured } from "./env";
import { serviceClient } from "./serviceDb";
import { normalizeEmail } from "./teamAccess";

export type WorkspaceMemberRow = {
  id: string;
  workspaceId: string;
  email: string;
  userId?: string | null;
  role: string;
  invitedAt: string;
  acceptedAt?: string | null;
};

type MemberDbRow = {
  id: string;
  workspace_id: string;
  member_email: string;
  member_user_id?: string | null;
  role?: string | null;
  invited_at?: string | null;
  accepted_at?: string | null;
};

function rowToRecord(row: MemberDbRow): WorkspaceMemberRow {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    email: row.member_email,
    userId: row.member_user_id || null,
    role: row.role || "member",
    invitedAt: row.invited_at || new Date().toISOString(),
    acceptedAt: row.accepted_at || null,
  };
}

function demoToRecord(row: DemoWorkspaceMember): WorkspaceMemberRow {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    email: row.email,
    userId: row.userId || null,
    role: row.role || "member",
    invitedAt: row.invitedAt,
    acceptedAt: row.acceptedAt || null,
  };
}

export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMemberRow[]> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return (db.workspaceMembers || [])
      .filter((m) => m.workspaceId === workspaceId)
      .sort((a, b) => a.invitedAt.localeCompare(b.invitedAt))
      .map(demoToRecord);
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("invited_at", { ascending: true });
  if (error) throw error;
  return ((data || []) as MemberDbRow[]).map(rowToRecord);
}

export async function inviteWorkspaceMember(workspaceId: string, email: string): Promise<WorkspaceMemberRow> {
  const clean = normalizeEmail(email);
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const list = db.workspaceMembers || [];
    const row: DemoWorkspaceMember = { id: `wm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, workspaceId, email: clean, role: "member", invitedAt: now };
    list.push(row);
    db.workspaceMembers = list;
    writeDemoDb(db);
    return demoToRecord(row);
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, member_email: clean, role: "member" })
    .select("*")
    .single();
  if (error) throw error;
  return rowToRecord(data as MemberDbRow);
}

export async function removeWorkspaceMember(workspaceId: string, memberId: string): Promise<boolean> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const list = db.workspaceMembers || [];
    const before = list.length;
    db.workspaceMembers = list.filter((m) => !(m.id === memberId && m.workspaceId === workspaceId));
    if (db.workspaceMembers.length === before) return false;
    writeDemoDb(db);
    return true;
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .delete()
    .eq("id", memberId)
    .eq("workspace_id", workspaceId)
    .select("id");
  if (error) throw error;
  return (data || []).length > 0;
}

/** Accept every pending invitation that matches this sign-in email. */
export async function acceptPendingInvites(userId: string, email: string): Promise<number> {
  const clean = normalizeEmail(email);
  if (!clean) return 0;
  const now = new Date().toISOString();
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const list = db.workspaceMembers || [];
    let changed = 0;
    for (const m of list) {
      if (!m.acceptedAt && !m.userId && m.email === clean) {
        m.userId = userId;
        m.acceptedAt = now;
        changed += 1;
      }
    }
    if (changed) writeDemoDb(db);
    return changed;
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .update({ member_user_id: userId, accepted_at: now })
    .eq("member_email", clean)
    .is("member_user_id", null)
    .is("accepted_at", null)
    .select("id");
  if (error) throw error;
  return (data || []).length;
}

/** One accepted membership for this user on this workspace, or null. */
export async function getAcceptedMembership(workspaceId: string, userId: string): Promise<WorkspaceMemberRow | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const row = (db.workspaceMembers || []).find((m) => m.workspaceId === workspaceId && m.userId === userId && m.acceptedAt);
    return row ? demoToRecord(row) : null;
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("member_user_id", userId)
    .not("accepted_at", "is", null)
    .maybeSingle();
  if (error) throw error;
  return data ? rowToRecord(data as MemberDbRow) : null;
}

/** Workspace ids shared with this user (accepted invitations only). */
export async function listAcceptedWorkspaceIds(userId: string): Promise<string[]> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return (db.workspaceMembers || []).filter((m) => m.userId === userId && m.acceptedAt).map((m) => m.workspaceId);
  }
  const admin = serviceClient();
  const { data, error } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("member_user_id", userId)
    .not("accepted_at", "is", null);
  if (error) throw error;
  return ((data || []) as { workspace_id: string }[]).map((r) => r.workspace_id);
}

/** Read a workspace owner id with the service role (for the member access check). */
export async function getWorkspaceOwnerIdAdmin(workspaceId: string): Promise<string | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return db.workspaces.find((w) => w.id === workspaceId)?.ownerId || null;
  }
  const admin = serviceClient();
  const { data, error } = await admin.from("workspaces").select("user_id").eq("id", workspaceId).maybeSingle();
  if (error) throw error;
  return (data as { user_id?: string } | null)?.user_id || null;
}
