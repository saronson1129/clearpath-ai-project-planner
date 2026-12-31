import { NextResponse } from "next/server";
import type { CurrentUser } from "./auth";
import {
  fileExportDenial,
  getPlanAccess,
  planDenialBody,
  planGenerateDenial,
  toolConnectDenial,
  toolExportDenial,
  workspaceCreateDenial,
  type PlanDenial,
} from "./planAccess";
import { getProfile, listWorkspaces } from "./store";

export type PlanAction = "workspace_create" | "plan_generate" | "file_export" | "tool_export" | "tool_connect";

/**
 * Check the signed-in user's plan for one action.
 * Returns null when the action is allowed, or the denial to send back as HTTP 403.
 */
export async function checkPlanAction(user: CurrentUser, action: PlanAction): Promise<PlanDenial | null> {
  const profile = await getProfile(user.id, user.email);
  const access = getPlanAccess(profile, new Date());
  switch (action) {
    case "workspace_create": {
      const count = (await listWorkspaces(user.id)).length;
      return workspaceCreateDenial(access, count);
    }
    case "plan_generate":
      return planGenerateDenial(access);
    case "file_export":
      return fileExportDenial(access);
    case "tool_export":
      return toolExportDenial(access);
    case "tool_connect":
      return toolConnectDenial(access);
  }
}

/** Enforce the plan on the server. Returns a 403 JSON response when blocked, otherwise null. */
export async function enforcePlan(user: CurrentUser, action: PlanAction): Promise<NextResponse | null> {
  const denial = await checkPlanAction(user, action);
  if (!denial) return null;
  return NextResponse.json(planDenialBody(denial), { status: 403 });
}
