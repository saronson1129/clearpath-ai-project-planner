"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { WorkspaceView } from "@/components/WorkspaceView";
import type { WorkspaceAccessInfo } from "@/lib/teamAccess";
import type { Workspace } from "@/lib/types";

export default function WorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { t } = useI18n();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [access, setAccess] = useState<WorkspaceAccessInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/workspaces/${params.id}`, { cache: "no-store" });
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        if (!res.ok) {
          if (active) setNotFound(true);
          return;
        }
        const data = await res.json();
        if (active) {
          setWs(data.workspace);
          setAccess(data.access || { role: "owner", ownerEmail: "", canManageTeam: false });
        }
      } catch {
        if (active) setNotFound(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [params.id, router]);

  if (loading) return <p className="text-sm text-slate-500">{t("common.loading")}</p>;
  if (notFound || !ws || !access) return <p className="text-sm text-slate-500">{t("ws.notFound")}</p>;
  return <WorkspaceView ws={ws} setWs={setWs} access={access} />;
}
