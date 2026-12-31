"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "./I18nProvider";

export type ClientPlanAccess = {
  plan: "trial" | "starter" | "pro" | "team";
  active: boolean;
  expired: boolean;
  workspacesLimit: number | null;
  canExportFiles: boolean;
  canUseToolExports: boolean;
  canConnectTools: boolean;
};

/** Load the signed-in user's plan access from /api/billing/status. Returns null until loaded. */
export function usePlanAccess(): ClientPlanAccess | null {
  const [access, setAccess] = useState<ClientPlanAccess | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/billing/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (live && data?.access) setAccess(data.access as ClientPlanAccess);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return access;
}

/** Translate a 403 plan error code into a lexicon key. Returns null for other errors. */
export function planErrorKey(code?: string | null, plan?: string | null): string | null {
  if (code === "trial_expired") return "pl.msgTrialEnded";
  if (code === "workspace_limit") return plan === "trial" ? "pl.msgWorkspaceLimitTrial" : "pl.msgWorkspaceLimitStarter";
  if (code === "upgrade_required") return "pl.msgStarterExports";
  return null;
}

/** Message key for a blocked file export (starter or expired). */
export function fileExportBlockKey(access: ClientPlanAccess | null): string | null {
  if (!access) return null;
  if (access.expired) return "pl.msgTrialEnded";
  if (!access.canExportFiles) return access.plan === "starter" ? "pl.msgStarterFileExports" : "pl.msgTrialEnded";
  return null;
}

/** Inline blocked message with a link to /pricing. */
export function PlanBlocked({ messageKey }: { messageKey: string }) {
  const { t } = useI18n();
  return (
    <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
      {t(messageKey)}{" "}
      <Link href="/pricing" className="font-semibold underline">
        {t("pl.viewPlans")}
      </Link>
    </p>
  );
}

/** Small plan name label (Free trial, Starter, Pro, Team). */
export function planNameKey(plan?: string | null): string {
  if (plan === "starter") return "pl.planStarter";
  if (plan === "pro") return "pl.planPro";
  if (plan === "team") return "pl.planTeam";
  return "pl.planTrial";
}
