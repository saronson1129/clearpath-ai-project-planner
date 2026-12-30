"use client";

import { useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { badgeCls } from "@/components/ui";
import type { ToolConnection, ToolProvider } from "@/lib/types";
import type { TabProps } from "./types";

const META: Record<ToolProvider, { name: string; color: string; initial: string }> = {
  asana: { name: "Asana", color: "bg-pink-100 text-pink-700", initial: "A" },
  jira: { name: "Jira", color: "bg-blue-100 text-blue-700", initial: "J" },
  trello: { name: "Trello", color: "bg-sky-100 text-sky-700", initial: "T" },
  monday: { name: "Monday", color: "bg-rose-100 text-rose-700", initial: "M" },
};

const STATUS_LABEL: Record<ToolConnection["status"], "int.notConnected" | "int.pending" | "int.connected"> = {
  not_connected: "int.notConnected",
  pending: "int.pending",
  connected: "int.connected",
};

export function IntegrationsTab({ ws, applyLocal }: TabProps) {
  const { t } = useI18n();
  const [names, setNames] = useState<Record<string, { workspaceName: string; externalId: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function valuesFor(conn: ToolConnection) {
    return names[conn.id] || { workspaceName: conn.workspaceName || "", externalId: conn.externalId || "" };
  }

  async function act(conn: ToolConnection, action: "connect" | "disconnect" | "export" | "import") {
    setBusy(conn.id + action);
    setMessage(null);
    try {
      const v = valuesFor(conn);
      const res = await fetch(`/api/workspaces/${ws.id}/connections/${conn.id}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, workspaceName: v.workspaceName, externalId: v.externalId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      applyLocal("connections", data.connection);
      setMessage(t("int.saved"));
    } catch {
      setMessage(t("common.error"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t("int.title")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">{t("int.subtitle")}</p>
        <p className="mt-1 max-w-3xl text-xs text-slate-500">{t("ui.integrationsPlaceholder")}</p>
      </div>
      {message ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}

      <div className="grid gap-4 md:grid-cols-2">
        {ws.connections.map((conn) => {
          const meta = META[conn.provider];
          const v = valuesFor(conn);
          const dis = busy !== null;
          return (
            <div key={conn.id} className="card space-y-3">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black ${meta.color}`}>{meta.initial}</span>
                <div>
                  <div className="font-semibold">{meta.name}</div>
                  <span className={`badge ${conn.status === "connected" ? badgeCls.closed : conn.status === "pending" ? badgeCls.mitigating : "bg-slate-100 text-slate-600"}`}>
                    {t(STATUS_LABEL[conn.status])}
                  </span>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="label">{t("int.workspaceName")}</label>
                  <input
                    className="input !py-1.5 text-sm"
                    value={v.workspaceName}
                    disabled={conn.status === "not_connected"}
                    onChange={(e) => setNames({ ...names, [conn.id]: { ...v, workspaceName: e.target.value } })}
                  />
                </div>
                <div>
                  <label className="label">{t("int.externalId")} <span className="normal-case text-slate-400">({t("common.optional")})</span></label>
                  <input
                    className="input !py-1.5 text-sm"
                    value={v.externalId}
                    disabled={conn.status === "not_connected"}
                    onChange={(e) => setNames({ ...names, [conn.id]: { ...v, externalId: e.target.value } })}
                  />
                </div>
              </div>

              {conn.note ? <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{conn.note}</p> : null}
              {conn.lastSync ? (
                <p className="text-xs text-slate-500">{t("int.lastSync")}: {new Date(conn.lastSync).toLocaleString()}</p>
              ) : null}

              <div className="flex flex-wrap gap-2">
                {conn.status === "not_connected" ? (
                  <button disabled={dis} onClick={() => act(conn, "connect")} className="btn-primary !py-1.5 text-xs">
                    {t("int.connect")}
                  </button>
                ) : (
                  <>
                    <button disabled={dis} onClick={() => act(conn, "export")} className="btn-secondary !py-1.5 text-xs">
                      {t("int.export")}
                    </button>
                    <button disabled={dis} onClick={() => act(conn, "import")} className="btn-secondary !py-1.5 text-xs">
                      {t("int.import")}
                    </button>
                    <button disabled={dis} onClick={() => act(conn, "disconnect")} className="btn-danger !py-1.5 text-xs">
                      {t("int.disconnect")}
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
        {ws.connections.length === 0 ? <p className="text-sm text-slate-500">{t("common.loading")}</p> : null}
      </div>
    </div>
  );
}
