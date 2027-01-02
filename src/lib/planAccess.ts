/**
 * Plan access rules for ClearPath Project & Benefits Solutions.
 * Pure module: no imports from the server or the browser. Used by all API routes and the UI.
 *
 * Plans: trial | starter | pro | team
 * Status keeps the Stripe-like values: trialing, active, canceled, past_due, unpaid, incomplete_expired, ...
 */

export type Plan = "trial" | "starter" | "pro" | "team";
export type PaidPlan = "starter" | "pro" | "team";

export type PlanProfile = {
  plan?: string | null;
  status?: string | null;
  trialEndsAt?: string | null;
};

export type PlanAccess = {
  plan: Plan;
  status: string;
  /** True while the plan is active. */
  active: boolean;
  /** True when the trial ended, the subscription ended or the payment failed. */
  expired: boolean;
  /** Max workspaces. null = unlimited. */
  workspacesLimit: number | null;
  canCreateWorkspace: boolean;
  canGeneratePlan: boolean;
  /** Excel, Word, PDF, MS Project and JSON file exports. */
  canExportFiles: boolean;
  /** Trello, Monday, Asana and Jira exports. */
  canUseToolExports: boolean;
  /** Trello, Monday, Asana and Jira connections. */
  canConnectTools: boolean;
};

export const PAID_PLANS: PaidPlan[] = ["starter", "pro", "team"];
export const PLAN_WORKSPACE_LIMITS: Record<Plan, number | null> = {
  trial: 2,
  starter: 3,
  pro: null,
  team: null,
};
export const TRIAL_DAYS = 14;

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "starter" || value === "pro" || value === "team";
}

export function normalizePlan(value: unknown): Plan {
  if (value === "starter" || value === "pro" || value === "team" || value === "trial") return value;
  return "trial";
}

/** Access for a profile at a point in time. */
export function getPlanAccess(profile: PlanProfile, now: Date = new Date()): PlanAccess {
  const plan = normalizePlan(profile.plan);
  const status = String(profile.status || "");
  let active = false;
  if (plan === "trial") {
    const ends = profile.trialEndsAt ? Date.parse(profile.trialEndsAt) : NaN;
    active = status === "trialing" && Number.isFinite(ends) && now.getTime() < ends;
  } else {
    active = status === "active";
  }
  const expired = !active;
  const canUsePro = active && plan !== "starter";
  return {
    plan,
    status,
    active,
    expired,
    workspacesLimit: PLAN_WORKSPACE_LIMITS[plan],
    canCreateWorkspace: active,
    canGeneratePlan: active,
    canExportFiles: canUsePro,
    canUseToolExports: canUsePro,
    canConnectTools: canUsePro,
  };
}

/* ---------- Shared denial codes and messages ---------- */

export type PlanDenialCode = "trial_expired" | "upgrade_required" | "workspace_limit";

export type PlanDenial = {
  code: PlanDenialCode;
  plan: Plan;
  message: string;
};

export const PLAN_MESSAGES = {
  trialExpired: "Your 14 day trial has ended. Upgrade to keep creating plans and using exports.",
  workspaceLimitTrial: "The free trial includes 2 workspaces.",
  workspaceLimitStarter: "Starter includes 3 workspaces. Upgrade to Pro for unlimited workspaces.",
  starterToolExports: "Tool exports are included in Pro.",
  starterFileExports: "Exports are included in Pro.",
  starterConnections: "Tool connections are included in Pro.",
} as const;

function expiredDenial(access: PlanAccess): PlanDenial {
  return { code: "trial_expired", plan: access.plan, message: PLAN_MESSAGES.trialExpired };
}

function starterDenial(access: PlanAccess, message: string): PlanDenial {
  return { code: "upgrade_required", plan: access.plan, message };
}

/** Create a workspace (blank or generated) or import a project JSON file. */
export function workspaceCreateDenial(access: PlanAccess, currentCount: number): PlanDenial | null {
  if (access.expired) return expiredDenial(access);
  const limit = access.workspacesLimit;
  if (limit !== null && currentCount >= limit) {
    return {
      code: "workspace_limit",
      plan: access.plan,
      message: access.plan === "trial" ? PLAN_MESSAGES.workspaceLimitTrial : PLAN_MESSAGES.workspaceLimitStarter,
    };
  }
  return null;
}

/** Generate a new plan (not saved) with POST /api/plan. */
export function planGenerateDenial(access: PlanAccess): PlanDenial | null {
  if (access.expired) return expiredDenial(access);
  return null;
}

/** File downloads: Excel, Word, PDF, MS Project XML, CSV and JSON. */
export function fileExportDenial(access: PlanAccess): PlanDenial | null {
  if (access.expired) return expiredDenial(access);
  if (!access.canExportFiles) return starterDenial(access, PLAN_MESSAGES.starterFileExports);
  return null;
}

/** Exports to Trello, Monday, Asana and Jira (and the legacy sync route). */
export function toolExportDenial(access: PlanAccess): PlanDenial | null {
  if (access.expired) return expiredDenial(access);
  if (!access.canUseToolExports) return starterDenial(access, PLAN_MESSAGES.starterToolExports);
  return null;
}

/** Connecting Trello, Monday, Asana or Jira. Disconnect is always allowed. */
export function toolConnectDenial(access: PlanAccess): PlanDenial | null {
  if (access.expired) return expiredDenial(access);
  if (!access.canConnectTools) return starterDenial(access, PLAN_MESSAGES.starterConnections);
  return null;
}

/** JSON body for a 403 plan denial. Every denial has a short user-readable message. */
export function planDenialBody(denial: PlanDenial): { error: string; code: PlanDenialCode; message: string; plan: Plan } {
  return { error: denial.message, code: denial.code, message: denial.message, plan: denial.plan };
}
