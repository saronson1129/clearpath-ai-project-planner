"use client";

import { useCallback, useEffect, useState } from "react";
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

type TrelloStatus = {
  configured: boolean;
  connected: boolean;
  username?: string | null;
  authorizeUrl?: string | null;
  storageError?: string | null;
};

type TrelloNotice = { kind: "ok" | "error"; text: string; url?: string };

export function IntegrationsTab({ ws, applyLocal }: TabProps) {
  const { t } = useI18n();
  const [names, setNames] = useState<Record<string, { workspaceName: string; externalId: string }>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [trello, setTrello] = useState<TrelloStatus | null>(null);
  const [trelloLoading, setTrelloLoading] = useState(true);
  const [trelloNotice, setTrelloNotice] = useState<TrelloNotice | null>(null);

  const loadTrello = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/trello/status", { cache: "no-store" });
      if (!res.ok) throw new Error("status");
      const data = (await res.json()) as TrelloStatus;
      setTrello(data);
    } catch {
      setTrello({ configured: false, connected: false, username: null, authorizeUrl: null });
    } finally {
      setTrelloLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrello();
  }, [loadTrello]);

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

  function connectTrello() {
    if (!trello?.authorizeUrl) return;
    try {
      window.sessionStorage.setItem("clearpath.trelloReturn", window.location.pathname);
    } catch {
      // ignore storage errors
    }
    window.location.href = trello.authorizeUrl;
  }

  async function disconnectTrello() {
    setBusy("trello-disconnect");
    setTrelloNotice(null);
    try {
      const res = await fetch("/api/integrations/trello/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.connection) applyLocal("connections", data.connection);
      setTrello((prev) => (prev ? { ...prev, connected: false, username: null } : prev));
      setTrelloNotice({ kind: "ok", text: t("int.trelloDisconnected") });
    } catch {
      setTrelloNotice({ kind: "error", text: t("int.trelloConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function exportTrello() {
    setBusy("trello-export");
    setTrelloNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/integrations/trello/export`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "not_connected") {
          setTrello((prev) => (prev ? { ...prev, connected: false, username: null } : prev));
          setTrelloNotice({ kind: "error", text: t("int.trelloExportNotConnected") });
        } else if (data.code === "trello_not_configured") {
          setTrello((prev) => (prev ? { ...prev, configured: false, authorizeUrl: null } : prev));
          setTrelloNotice({ kind: "error", text: t("int.trelloNotConfigured") });
        } else {
          setTrelloNotice({ kind: "error", text: t("int.trelloExportError") });
        }
        return;
      }
      if (data.connection) applyLocal("connections", data.connection);
      setTrelloNotice({ kind: "ok", text: t("int.trelloExportSuccess"), url: data.boardUrl });
    } catch {
      setTrelloNotice({ kind: "error", text: t("int.trelloExportError") });
    } finally {
      setBusy(null);
    }
  }

  const trelloMeta = META.trello;
  const trelloConn = ws.connections.find((c) => c.provider === "trello");
  const savedBoardUrl = trelloConn?.note && /^https?:\/\//.test(trelloConn.note) ? trelloConn.note : null;
  const placeholderConns = ws.connections.filter((c) => c.provider !== "trello");
  const trelloBusy = busy !== null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t("int.title")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">{t("int.trelloSubtitle")}</p>
      </div>
      {message ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}

      <div className="grid gap-4 md:grid-cols-2">
        {/* Trello: live connector */}
        <div className="card space-y-3">
          <div className="flex items-center gap-3">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black ${trelloMeta.color}`}>{trelloMeta.initial}</span>
            <div>
              <div className="font-semibold">{trelloMeta.name}</div>
              <span className={`badge ${trello?.connected ? badgeCls.closed : "bg-slate-100 text-slate-600"}`}>
                {t(trello?.connected ? "int.connected" : "int.notConnected")}
              </span>
            </div>
          </div>

          {trelloLoading ? (
            <p className="text-sm text-slate-500">{t("common.loading")}</p>
          ) : !trello || !trello.configured ? (
            <>
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">{t("int.trelloNotConfigured")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled className="btn-primary !py-1.5 text-xs opacity-50">
                  {t("int.trelloConnect")}
                </button>
              </div>
            </>
          ) : !trello.connected ? (
            <>
              <p className="text-xs text-slate-500">{t("int.trelloConnectHint")}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={trelloBusy} onClick={connectTrello} className="btn-primary !py-1.5 text-xs">
                  {t("int.trelloConnect")}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
                {trello.username
                  ? t("int.trelloConnectedAs").replace("{username}", trello.username)
                  : t("int.connected")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={trelloBusy} onClick={exportTrello} className="btn-primary !py-1.5 text-xs">
                  {t("int.trelloExport")}
                </button>
                <button type="button" disabled={trelloBusy} onClick={disconnectTrello} className="btn-danger !py-1.5 text-xs">
                  {t("int.trelloDisconnect")}
                </button>
              </div>
            </>
          )}

          {trelloNotice ? (
            <p className={`rounded-lg p-2 text-xs ${trelloNotice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {trelloNotice.text}
              {trelloNotice.url ? (
                <>
                  {" "}
                  <a href={trelloNotice.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    {t("int.trelloOpenBoard")}
                  </a>
                </>
              ) : null}
            </p>
          ) : null}

          {savedBoardUrl && trello?.connected && (!trelloNotice || !trelloNotice.url) ? (
            <p className="text-xs text-slate-600">
              {t("int.lastSync")}: {trelloConn?.lastSync ? new Date(trelloConn.lastSync).toLocaleString() : ""} ·{" "}
              <a href={savedBoardUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
                {t("int.trelloOpenBoard")}
              </a>
            </p>
          ) : null}
        </div>

        {/* Asana, Jira and Monday: placeholders for now */}
        {placeholderConns.map((conn) => {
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
