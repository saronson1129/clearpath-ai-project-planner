/**
 * Workspace access check for every workspace read and write route.
 *
 * - Owner path: the workspace row belongs to the signed-in user. This is the same check as before.
 * - Member path: an accepted workspace_members row for this user and this workspace, and the
 *   owner's Team subscription must be active. Member data access uses the service role because
 *   row level security allows the owner only. All member queries filter by workspace_id and
 *   write with user_id = owner id, so member edits stay in the owner's data.
 * - Nothing else returns a workspace. A member gets 404 on every other workspace of the owner.
 */
import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import type { CurrentUser } from "./auth";
import { readDemoDb } from "./demoDb";
import { supabaseConfigured } from "./env";
import { getPlanAccess } from "./planAccess";
import { serviceKey } from "./serviceDb";
import { getProfile, listWorkspacesByIds, type Profile } from "./store";
import { createSupabaseServerClient } from "./supabase/server";
import { canManageTeam, memberAccessAllowed, resolveWorkspaceRole, type WorkspaceRole, type WorkspaceAccessInfo } from "./teamAccess";
import type { Workspace } from "./types";
import { getAcceptedMembership, getWorkspaceOwnerIdAdmin, listAcceptedWorkspaceIds } from "./workspaceMembers";

export type WorkspaceActor = {
  workspaceId: string;
  role: WorkspaceRole;
  ownerId: string;
  ownerProfile: Profile;
  ownerEmail: string;
};

export type StoreAccess = { ownerId: string; admin: boolean };

export function actorAccess(actor: WorkspaceActor): StoreAccess {
  return { ownerId: actor.ownerId, admin: actor.role === "member" };
}

export function workspaceNotFound() {
  return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
}

export function ownerOnlyResponse() {
  return NextResponse.json(
    { error: "Only the workspace owner can do this.", code: "owner_only", message: "Only the workspace owner can do this." },
    { status: 403 },
  );
}

export function memberReadOnlyResponse() {
  return NextResponse.json(
    { error: "Members can edit tasks and CRAID items only.", code: "member_read_only", message: "Members can edit tasks and CRAID items only." },
    { status: 403 },
  );
}

export function teamPlanRequiredResponse() {
  return NextResponse.json(
    { error: "Team seats are included in the Team plan.", code: "team_plan_required", message: "Team seats are included in the Team plan." },
    { status: 403 },
  );
}

async function workspaceOwnedBy(userId: string, workspaceId: string): Promise<boolean> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return db.workspaces.some((w) => w.id === workspaceId && w.ownerId === userId);
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("workspaces").select("id").eq("id", workspaceId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

type ProfileDbRow = {
  id: string;
  email?: string | null;
  plan?: string | null;
  status?: string | null;
  trial_ends_at?: string | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
};

/** Read another user's profile (the workspace owner) with the service role. */
export async function readOwnerProfile(ownerId: string): Promise<Profile | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return db.profiles[ownerId] || null;
  }
  const key = serviceKey();
  if (!key) return null;
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await admin.from("profiles").select("*").eq("id", ownerId).maybeSingle();
  if (error || !data) return null;
  const row = data as ProfileDbRow;
  return {
    id: row.id,
    email: row.email || undefined,
    plan: (row.plan as Profile["plan"]) || "trial",
    status: row.status || "trialing",
    trialEndsAt: row.trial_ends_at || new Date().toISOString(),
    stripeCustomerId: row.stripe_customer_id || undefined,
    stripeSubscriptionId: row.stripe_subscription_id || undefined,
  };
}

/**
 * Resolve read access to one workspace for the signed-in user.
 * Returns the actor (owner or member) or null. Null means "not found" (404) to the caller.
 */
export async function getWorkspaceActor(user: CurrentUser, workspaceId: string): Promise<WorkspaceActor | null> {
  // Owner path: unchanged owner check.
  if (await workspaceOwnedBy(user.id, workspaceId)) {
    const ownerProfile = await getProfile(user.id, user.email);
    return { workspaceId, role: "owner", ownerId: user.id, ownerProfile, ownerEmail: user.email || ownerProfile.email || "" };
  }

  // Member path: accepted membership + active Team plan of the owner.
  if (user.isDemo) return null;
  try {
    const membership = await getAcceptedMembership(workspaceId, user.id);
    if (!membership) return null;
    const ownerId = await getWorkspaceOwnerIdAdmin(workspaceId);
    if (!ownerId || ownerId === user.id) return null;
    const role = resolveWorkspaceRole({ id: workspaceId, ownerId }, user.id, membership);
    if (role !== "member") return null;
    const ownerProfile = await readOwnerProfile(ownerId);
    if (!ownerProfile) return null;
    if (!memberAccessAllowed(ownerProfile, new Date())) return null;
    return { workspaceId, role: "member", ownerId, ownerProfile, ownerEmail: ownerProfile.email || "" };
  } catch (e) {
    console.error("workspace member access check failed", e);
    return null;
  }
}

/** Workspaces shared with this user, while the owner's Team plan is active. */
export async function listSharedWorkspaces(user: CurrentUser): Promise<(Workspace & { sharedByEmail: string })[]> {
  if (user.isDemo) return [];
  try {
    const ids = await listAcceptedWorkspaceIds(user.id);
    if (!ids.length) return [];
    const candidates = await listWorkspacesByIds(ids);
    const cache = new Map<string, { active: boolean; email: string }>();
    const result: (Workspace & { sharedByEmail: string })[] = [];
    for (const ws of candidates) {
      let entry = cache.get(ws.ownerId);
      if (!entry) {
        const profile = await readOwnerProfile(ws.ownerId);
        entry = { active: profile ? memberAccessAllowed(profile, new Date()) : false, email: profile?.email || "" };
        cache.set(ws.ownerId, entry);
      }
      if (entry.active) result.push({ ...ws, sharedByEmail: entry.email });
    }
    return result;
  } catch (e) {
    console.error("shared workspaces failed", e);
    return [];
  }
}

/** Access info returned with GET /api/workspaces/:id for the workspace page. */
export function workspaceAccessInfo(actor: WorkspaceActor): WorkspaceAccessInfo {
  const access = getPlanAccess(actor.ownerProfile, new Date());
  return { role: actor.role, ownerEmail: actor.ownerEmail, canManageTeam: canManageTeam(access, actor.role) };
}
