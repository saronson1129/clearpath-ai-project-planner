"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/components/I18nProvider";
import { badgeCls } from "@/components/ui";
import { planErrorKey } from "@/components/PlanNotice";
import type { ToolProvider } from "@/lib/types";
import type { TabProps } from "./types";
import { JiraIntegrationCard } from "./JiraIntegrationCard";

const META: Record<ToolProvider, { name: string; color: string; initial: string }> = {
  asana: { name: "Asana", color: "bg-pink-100 text-pink-700", initial: "A" },
  jira: { name: "Jira", color: "bg-blue-100 text-blue-700", initial: "J" },
  trello: { name: "Trello", color: "bg-sky-100 text-sky-700", initial: "T" },
  monday: { name: "Monday", color: "bg-rose-100 text-rose-700", initial: "M" },
};

type TrelloStatus = {
  configured: boolean;
  connected: boolean;
  username?: string | null;
  authorizeUrl?: string | null;
  storageError?: string | null;
};

type MondayStatus = {
  configured: boolean;
  connected: boolean;
  userName?: string | null;
  storageError?: string | null;
};

type AsanaStatus = {
  configured: boolean;
  connected: boolean;
  userName?: string | null;
  storageError?: string | null;
};

type Notice = { kind: "ok" | "error"; text: string; url?: string; pricing?: boolean };

export function IntegrationsTab({ ws, applyLocal }: TabProps) {
  const { t } = useI18n();
  const [busy, setBusy] = useState<string | null>(null);

  const [trello, setTrello] = useState<TrelloStatus | null>(null);
  const [trelloLoading, setTrelloLoading] = useState(true);
  const [trelloNotice, setTrelloNotice] = useState<Notice | null>(null);

  const [monday, setMonday] = useState<MondayStatus | null>(null);
  const [mondayLoading, setMondayLoading] = useState(true);
  const [mondayNotice, setMondayNotice] = useState<Notice | null>(null);
  const [mondayToken, setMondayToken] = useState("");

  const [asana, setAsana] = useState<AsanaStatus | null>(null);
  const [asanaLoading, setAsanaLoading] = useState(true);
  const [asanaNotice, setAsanaNotice] = useState<Notice | null>(null);
  const [asanaToken, setAsanaToken] = useState("");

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

  const loadMonday = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/monday/status", { cache: "no-store" });
      if (!res.ok) throw new Error("status");
      const data = (await res.json()) as MondayStatus;
      setMonday(data);
    } catch {
      setMonday({ configured: true, connected: false, userName: null });
    } finally {
      setMondayLoading(false);
    }
  }, []);

  const loadAsana = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/asana/status", { cache: "no-store" });
      if (!res.ok) throw new Error("status");
      const data = (await res.json()) as AsanaStatus;
      setAsana(data);
    } catch {
      setAsana({ configured: true, connected: false, userName: null });
    } finally {
      setAsanaLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrello();
    loadMonday();
    loadAsana();
  }, [loadTrello, loadMonday, loadAsana]);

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
        const planKey = planErrorKey(data.code, data.plan);
        if (planKey) {
          setTrelloNotice({ kind: "error", text: t(planKey), pricing: true });
        } else if (data.code === "not_connected") {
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

  async function connectMonday(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = mondayToken.trim();
    if (!token) {
      setMondayNotice({ kind: "error", text: t("int.mondayMissingToken") });
      return;
    }
    setBusy("monday-connect");
    setMondayNotice(null);
    try {
      const res = await fetch("/api/integrations/monday/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        setMondayNotice(
          planKey
            ? { kind: "error", text: t(planKey), pricing: true }
            : {
                kind: "error",
                text: data.code === "invalid_token" ? t("int.mondayInvalidToken") : t("int.mondayConnectError"),
              },
        );
        return;
      }
      const name = typeof data.name === "string" ? data.name : "";
      setMonday({ configured: true, connected: true, userName: name || null });
      setMondayToken("");
      setMondayNotice({
        kind: "ok",
        text: name ? t("int.mondayConnectedAs").replace("{name}", name) : t("int.connected"),
      });
    } catch {
      setMondayNotice({ kind: "error", text: t("int.mondayConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function disconnectMonday() {
    setBusy("monday-disconnect");
    setMondayNotice(null);
    try {
      const res = await fetch("/api/integrations/monday/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.connection) applyLocal("connections", data.connection);
      setMonday((prev) => (prev ? { ...prev, connected: false, userName: null } : prev));
      setMondayNotice({ kind: "ok", text: t("int.mondayDisconnected") });
    } catch {
      setMondayNotice({ kind: "error", text: t("int.mondayConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function exportMonday() {
    setBusy("monday-export");
    setMondayNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/integrations/monday/export`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        if (planKey) {
          setMondayNotice({ kind: "error", text: t(planKey), pricing: true });
        } else if (data.code === "not_connected") {
          setMonday((prev) => (prev ? { ...prev, connected: false, userName: null } : prev));
          setMondayNotice({ kind: "error", text: t("int.mondayExportNotConnected") });
        } else if (data.code === "invalid_token") {
          setMondayNotice({ kind: "error", text: t("int.mondayInvalidToken") });
        } else {
          const detail = typeof data.error === "string" && data.error ? ` ${data.error}` : "";
          setMondayNotice({ kind: "error", text: t("int.mondayExportError") + detail });
        }
        return;
      }
      if (data.connection) applyLocal("connections", data.connection);
      setMondayNotice({ kind: "ok", text: t("int.mondayExportSuccess"), url: data.boardUrl });
    } catch {
      setMondayNotice({ kind: "error", text: t("int.mondayExportError") });
    } finally {
      setBusy(null);
    }
  }

  async function connectAsana(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = asanaToken.trim();
    if (!token) {
      setAsanaNotice({ kind: "error", text: t("int.asanaMissingToken") });
      return;
    }
    setBusy("asana-connect");
    setAsanaNotice(null);
    try {
      const res = await fetch("/api/integrations/asana/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        setAsanaNotice(
          planKey
            ? { kind: "error", text: t(planKey), pricing: true }
            : {
                kind: "error",
                text: data.code === "invalid_token" ? t("int.asanaInvalidToken") : t("int.asanaConnectError"),
              },
        );
        return;
      }
      const name = typeof data.name === "string" ? data.name : "";
      setAsana({ configured: true, connected: true, userName: name || null });
      setAsanaToken("");
      setAsanaNotice({
        kind: "ok",
        text: name ? t("int.asanaConnectedAs").replace("{name}", name) : t("int.connected"),
      });
    } catch {
      setAsanaNotice({ kind: "error", text: t("int.asanaConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function disconnectAsana() {
    setBusy("asana-disconnect");
    setAsanaNotice(null);
    try {
      const res = await fetch("/api/integrations/asana/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.connection) applyLocal("connections", data.connection);
      setAsana((prev) => (prev ? { ...prev, connected: false, userName: null } : prev));
      setAsanaNotice({ kind: "ok", text: t("int.asanaDisconnected") });
    } catch {
      setAsanaNotice({ kind: "error", text: t("int.asanaConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function exportAsana() {
    setBusy("asana-export");
    setAsanaNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/integrations/asana/export`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        if (planKey) {
          setAsanaNotice({ kind: "error", text: t(planKey), pricing: true });
        } else if (data.code === "not_connected") {
          setAsana((prev) => (prev ? { ...prev, connected: false, userName: null } : prev));
          setAsanaNotice({ kind: "error", text: t("int.asanaExportNotConnected") });
        } else if (data.code === "invalid_token") {
          setAsanaNotice({ kind: "error", text: t("int.asanaInvalidToken") });
        } else {
          const detail = typeof data.error === "string" && data.error ? ` ${data.error}` : "";
          setAsanaNotice({ kind: "error", text: t("int.asanaExportError") + detail });
        }
        return;
      }
      if (data.connection) applyLocal("connections", data.connection);
      setAsanaNotice({ kind: "ok", text: t("int.asanaExportSuccess"), url: data.projectUrl });
    } catch {
      setAsanaNotice({ kind: "error", text: t("int.asanaExportError") });
    } finally {
      setBusy(null);
    }
  }

  const trelloMeta = META.trello;
  const trelloConn = ws.connections.find((c) => c.provider === "trello");
  const savedBoardUrl = trelloConn?.note && /^https?:\/\//.test(trelloConn.note) ? trelloConn.note : null;
  const mondayMeta = META.monday;
  const mondayConn = ws.connections.find((c) => c.provider === "monday");
  const savedMondayUrl = mondayConn?.note && /^https?:\/\//.test(mondayConn.note) ? mondayConn.note : null;
  const asanaMeta = META.asana;
  const asanaConn = ws.connections.find((c) => c.provider === "asana");
  const savedAsanaUrl = asanaConn?.note && /^https?:\/\//.test(asanaConn.note) ? asanaConn.note : null;
  const trelloBusy = busy !== null;
  const mondayBusy = busy !== null;
  const asanaBusy = busy !== null;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">{t("int.title")}</h2>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">{t("int.integrationsSubtitle")}</p>
      </div>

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
              {trelloNotice.pricing ? (
                <>
                  {" "}
                  <a href="/pricing" className="font-semibold underline">
                    {t("pl.viewPlans")}
                  </a>
                </>
              ) : null}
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

        {/* Monday: live connector */}
        <div className="card space-y-3">
          <div className="flex items-center gap-3">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black ${mondayMeta.color}`}>{mondayMeta.initial}</span>
            <div>
              <div className="font-semibold">{mondayMeta.name}</div>
              <span className={`badge ${monday?.connected ? badgeCls.closed : "bg-slate-100 text-slate-600"}`}>
                {t(monday?.connected ? "int.connected" : "int.notConnected")}
              </span>
            </div>
          </div>

          {mondayLoading ? (
            <p className="text-sm text-slate-500">{t("common.loading")}</p>
          ) : !monday || !monday.connected ? (
            <>
              <p className="text-xs text-slate-500">{t("int.mondayConnectHint")}</p>
              <form onSubmit={connectMonday} className="space-y-2">
                <div>
                  <label className="label" htmlFor="monday-api-token">
                    {t("int.mondayTokenLabel")}
                  </label>
                  <input
                    id="monday-api-token"
                    type="password"
                    autoComplete="off"
                    className="input !py-1.5 text-sm"
                    placeholder={t("int.mondayTokenPlaceholder")}
                    value={mondayToken}
                    disabled={mondayBusy}
                    onChange={(e) => setMondayToken(e.target.value)}
                  />
                </div>
                <button type="submit" disabled={mondayBusy} className="btn-primary !py-1.5 text-xs">
                  {t("int.mondayConnect")}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
                {monday.userName
                  ? t("int.mondayConnectedAs").replace("{name}", monday.userName)
                  : t("int.connected")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={mondayBusy} onClick={exportMonday} className="btn-primary !py-1.5 text-xs">
                  {t("int.mondayExport")}
                </button>
                <button type="button" disabled={mondayBusy} onClick={disconnectMonday} className="btn-danger !py-1.5 text-xs">
                  {t("int.mondayDisconnect")}
                </button>
              </div>
            </>
          )}

          {mondayNotice ? (
            <p className={`rounded-lg p-2 text-xs ${mondayNotice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {mondayNotice.text}
              {mondayNotice.pricing ? (
                <>
                  {" "}
                  <a href="/pricing" className="font-semibold underline">
                    {t("pl.viewPlans")}
                  </a>
                </>
              ) : null}
              {mondayNotice.url ? (
                <>
                  {" "}
                  <a href={mondayNotice.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    {t("int.mondayOpenBoard")}
                  </a>
                </>
              ) : null}
            </p>
          ) : null}

          {savedMondayUrl && monday?.connected && (!mondayNotice || !mondayNotice.url) ? (
            <p className="text-xs text-slate-600">
              {t("int.lastSync")}: {mondayConn?.lastSync ? new Date(mondayConn.lastSync).toLocaleString() : ""} ·{" "}
              <a href={savedMondayUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
                {t("int.mondayOpenBoard")}
              </a>
            </p>
          ) : null}
        </div>

        {/* Asana: live connector */}
        <div className="card space-y-3">
          <div className="flex items-center gap-3">
            <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-black ${asanaMeta.color}`}>{asanaMeta.initial}</span>
            <div>
              <div className="font-semibold">{asanaMeta.name}</div>
              <span className={`badge ${asana?.connected ? badgeCls.closed : "bg-slate-100 text-slate-600"}`}>
                {t(asana?.connected ? "int.connected" : "int.notConnected")}
              </span>
            </div>
          </div>

          {asanaLoading ? (
            <p className="text-sm text-slate-500">{t("common.loading")}</p>
          ) : !asana || !asana.connected ? (
            <>
              <p className="text-xs text-slate-500">{t("int.asanaConnectHint")}</p>
              <form onSubmit={connectAsana} className="space-y-2">
                <div>
                  <label className="label" htmlFor="asana-access-token">
                    {t("int.asanaTokenLabel")}
                  </label>
                  <input
                    id="asana-access-token"
                    type="password"
                    autoComplete="off"
                    className="input !py-1.5 text-sm"
                    placeholder={t("int.asanaTokenPlaceholder")}
                    value={asanaToken}
                    disabled={asanaBusy}
                    onChange={(e) => setAsanaToken(e.target.value)}
                  />
                </div>
                <button type="submit" disabled={asanaBusy} className="btn-primary !py-1.5 text-xs">
                  {t("int.asanaConnect")}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
                {asana.userName
                  ? t("int.asanaConnectedAs").replace("{name}", asana.userName)
                  : t("int.connected")}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={asanaBusy} onClick={exportAsana} className="btn-primary !py-1.5 text-xs">
                  {t("int.asanaExport")}
                </button>
                <button type="button" disabled={asanaBusy} onClick={disconnectAsana} className="btn-danger !py-1.5 text-xs">
                  {t("int.asanaDisconnect")}
                </button>
              </div>
            </>
          )}

          {asanaNotice ? (
            <p className={`rounded-lg p-2 text-xs ${asanaNotice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
              {asanaNotice.text}
              {asanaNotice.pricing ? (
                <>
                  {" "}
                  <a href="/pricing" className="font-semibold underline">
                    {t("pl.viewPlans")}
                  </a>
                </>
              ) : null}
              {asanaNotice.url ? (
                <>
                  {" "}
                  <a href={asanaNotice.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                    {t("int.asanaOpenProject")}
                  </a>
                </>
              ) : null}
            </p>
          ) : null}

          {savedAsanaUrl && asana?.connected && (!asanaNotice || !asanaNotice.url) ? (
            <p className="text-xs text-slate-600">
              {t("int.lastSync")}: {asanaConn?.lastSync ? new Date(asanaConn.lastSync).toLocaleString() : ""} ·{" "}
              <a href={savedAsanaUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
                {t("int.asanaOpenProject")}
              </a>
            </p>
          ) : null}
        </div>

        {/* Jira: live connector (own component to keep this file small) */}
        <JiraIntegrationCard ws={ws} applyLocal={applyLocal} />
      </div>
    </div>
  );
}
