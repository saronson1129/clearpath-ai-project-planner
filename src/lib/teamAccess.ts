/**
 * Team seat and shared workspace rules. Pure module: no server or browser imports.
 * Used by the API routes, the UI and the tests.
 *
 * Team includes 5 seats total: the owner plus 4 invited people (pending or accepted).
 * Members use the owner's Team access. Their own plan does not matter.
 */
import { getPlanAccess, type PlanAccess, type PlanProfile } from "./planAccess";
import type { Collection } from "./types";

export type WorkspaceRole = "owner" | "member";

/** Small access info shared with the workspace page. */
export type WorkspaceAccessInfo = {
  role: WorkspaceRole;
  ownerEmail: string;
  canManageTeam: boolean;
};

export type TeamMemberLike = {
  id: string;
  email: string;
  userId?: string | null;
  invitedAt?: string;
  acceptedAt?: string | null;
};

export type MembershipLike = {
  workspaceId: string;
  userId?: string | null;
  acceptedAt?: string | null;
};

export type InviteDenialCode = "invalid_email" | "cannot_invite_owner" | "already_invited" | "seat_limit";

export const TEAM_SEAT_LIMIT = 5;
export const SEAT_LIMIT_MESSAGE = "Team includes 5 seats, including you.";

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isValidEmail(email: string): boolean {
  return email.length > 3 && email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Team seats are open only while the owner has an active Team subscription. */
export function isTeamActive(access: PlanAccess): boolean {
  return access.plan === "team" && access.active;
}

/** The Team tab and its routes are for an active Team owner only. */
export function canManageTeam(access: PlanAccess, role: WorkspaceRole | string): boolean {
  return role === "owner" && isTeamActive(access);
}

/** Seats used = the owner plus every workspace_members row (pending or accepted). */
export function seatsUsed(members: Pick<TeamMemberLike, "id">[]): number {
  return 1 + members.length;
}

/** Check one invite on the server side input. Returns null when the invite is allowed. */
export function inviteDenial(members: TeamMemberLike[], ownerEmail: string, rawEmail: unknown): { code: InviteDenialCode; message: string } | null {
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) return { code: "invalid_email", message: "Enter a valid email address." };
  if (email === normalizeEmail(ownerEmail)) return { code: "cannot_invite_owner", message: "You cannot invite your own email." };
  if (members.some((m) => normalizeEmail(m.email) === email)) {
    return { code: "already_invited", message: "This email already has a seat in this workspace." };
  }
  if (seatsUsed(members) >= TEAM_SEAT_LIMIT) return { code: "seat_limit", message: SEAT_LIMIT_MESSAGE };
  return null;
}

/** True when a pending invitation belongs to this sign-in email. */
export function inviteMatchesEmail(inviteEmail: string, userEmail: string): boolean {
  const a = normalizeEmail(inviteEmail);
  return a.length > 0 && a === normalizeEmail(userEmail);
}

/** Owner or accepted member of this exact workspace. Nothing else. */
export function resolveWorkspaceRole(
  workspace: { id: string; ownerId: string },
  actorId: string,
  membership: MembershipLike | null,
): WorkspaceRole | null {
  if (workspace.ownerId === actorId) return "owner";
  if (membership && membership.workspaceId === workspace.id && membership.userId === actorId && membership.acceptedAt) return "member";
  return null;
}

/** Member access works only while the owner's Team plan is active. */
export function memberAccessAllowed(ownerProfile: PlanProfile, now: Date = new Date()): boolean {
  return isTeamActive(getPlanAccess(ownerProfile, now));
}

/** Members edit tasks and CRAID items only. Everything else is owner-only. */
export function canEditCollection(role: WorkspaceRole | string, collection: Collection | string): boolean {
  if (role === "owner") return true;
  return collection === "tasks" || collection === "craid";
}

/** Tool connectors use the owner's connected accounts and stay owner-only. */
export function canUseToolConnectors(role: WorkspaceRole | string): boolean {
  return role === "owner";
}
