"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useI18n } from "@/components/I18nProvider";
import { badgeCls } from "@/components/ui";
import { planErrorKey } from "@/components/PlanNotice";
import type { TabProps } from "./types";

type JiraStatus = {
  configured?: boolean;
  connected: boolean;
  displayName?: string | null;
  siteUrl?: string | null;
  host?: string | null;
  storageError?: string | null;
};

type JiraProject = { key: string; name: string };

type Notice = { kind: "ok" | "error"; text: string; url?: string; url2?: string; pricing?: boolean };

/**
 * Jira Cloud connector card. Each user connects their own Jira site with the
 * site URL, email and an API token. The user picks a Jira project, then exports the plan.
 */
export function JiraIntegrationCard({ ws, applyLocal }: Pick<TabProps, "ws" | "applyLocal">) {
  const { t } = useI18n();
  const [jira, setJira] = useState<JiraStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [siteUrl, setSiteUrl] = useState("");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");

  const [projects, setProjects] = useState<JiraProject[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [projectKey, setProjectKey] = useState("");

  const jiraConn = ws.connections.find((c) => c.provider === "jira");
  const savedProjectKey = jiraConn?.externalId || "";
  const savedUrl = jiraConn?.note && /^https?:\/\//.test(jiraConn.note) ? jiraConn.note : null;

  const loadJira = useCallback(async () => {
    try {
      const res = await fetch("/api/integrations/jira/status", { cache: "no-store" });
      if (!res.ok) throw new Error("status");
      const data = (await res.json()) as JiraStatus;
      setJira(data);
    } catch {
      setJira({ configured: true, connected: false, displayName: null, siteUrl: null, host: null });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadProjects = useCallback(
    async (preferredKey?: string) => {
      setProjectsLoading(true);
      setProjectsError(null);
      try {
        const res = await fetch("/api/integrations/jira/projects", { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) {
          setProjects([]);
          setProjectKey("");
          setProjectsError(
            data.code === "not_connected" ? t("int.jiraExportNotConnected") : t("int.jiraProjectsError"),
          );
          return;
        }
        const list: JiraProject[] = Array.isArray(data.projects) ? data.projects : [];
        setProjects(list);
        const preferredOk = preferredKey && list.some((p) => p.key === preferredKey) ? preferredKey : "";
        setProjectKey(preferredOk || list[0]?.key || "");
        setProjectsError(list.length === 0 ? t("int.jiraProjectsEmpty") : null);
      } catch {
        setProjects([]);
        setProjectKey("");
        setProjectsError(t("int.jiraProjectsError"));
      } finally {
        setProjectsLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    loadJira();
  }, [loadJira]);

  useEffect(() => {
    if (jira?.connected) loadProjects(savedProjectKey);
  }, [jira?.connected, savedProjectKey, loadProjects]);

  async function connectJira(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!siteUrl.trim() || !email.trim() || !token.trim()) {
      setNotice({ kind: "error", text: t("int.jiraMissingFields") });
      return;
    }
    setBusy("jira-connect");
    setNotice(null);
    try {
      const res = await fetch("/api/integrations/jira/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl: siteUrl.trim(), email: email.trim(), token: token.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        if (planKey) {
          setNotice({ kind: "error", text: t(planKey), pricing: true });
        } else if (data.code === "invalid_site") {
          setNotice({ kind: "error", text: t("int.jiraInvalidSite") });
        } else if (data.code === "invalid_email") {
          setNotice({ kind: "error", text: t("int.jiraInvalidEmail") });
        } else if (data.code === "invalid_token") {
          setNotice({ kind: "error", text: t("int.jiraInvalidToken") });
        } else if (data.code === "missing_fields") {
          setNotice({ kind: "error", text: t("int.jiraMissingFields") });
        } else {
          const detail = typeof data.error === "string" && data.error ? ` ${data.error}` : "";
          setNotice({ kind: "error", text: t("int.jiraConnectError") + detail });
        }
        return;
      }
      const name = typeof data.name === "string" ? data.name : "";
      const host = typeof data.host === "string" ? data.host : "";
      setJira({
        configured: true,
        connected: true,
        displayName: name || null,
        siteUrl: typeof data.siteUrl === "string" ? data.siteUrl : null,
        host: host || null,
      });
      setToken("");
      setNotice({ kind: "ok", text: t("int.jiraConnectedAs").replace("{name}", name).replace("{host}", host) });
    } catch {
      setNotice({ kind: "error", text: t("int.jiraConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function disconnectJira() {
    setBusy("jira-disconnect");
    setNotice(null);
    try {
      const res = await fetch("/api/integrations/jira/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId: ws.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.connection) applyLocal("connections", data.connection);
      setJira({ configured: true, connected: false, displayName: null, siteUrl: null, host: null });
      setProjects([]);
      setProjectKey("");
      setProjectsError(null);
      setNotice({ kind: "ok", text: t("int.jiraDisconnected") });
    } catch {
      setNotice({ kind: "error", text: t("int.jiraConnectError") });
    } finally {
      setBusy(null);
    }
  }

  async function exportJira() {
    if (!projectKey) {
      setNotice({ kind: "error", text: t("int.jiraProjectRequired") });
      return;
    }
    setBusy("jira-export");
    setNotice(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/integrations/jira/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        const planKey = planErrorKey(data.code, data.plan);
        if (planKey) {
          setNotice({ kind: "error", text: t(planKey), pricing: true });
        } else if (data.code === "not_connected") {
          setJira((prev) => (prev ? { ...prev, connected: false, displayName: null } : prev));
          setNotice({ kind: "error", text: t("int.jiraExportNotConnected") });
        } else if (data.code === "invalid_token") {
          setNotice({ kind: "error", text: t("int.jiraInvalidToken") });
        } else if (data.code === "project_required") {
          setNotice({ kind: "error", text: t("int.jiraProjectRequired") });
        } else {
          const detail = typeof data.error === "string" && data.error ? ` ${data.error}` : "";
          setNotice({ kind: "error", text: t("int.jiraExportError") + detail });
        }
        return;
      }
      if (data.connection) applyLocal("connections", data.connection);
      setNotice({
        kind: "ok",
        text: t("int.jiraExportSuccess"),
        url: data.projectUrl,
        url2: data.firstIssueUrl,
      });
    } catch {
      setNotice({ kind: "error", text: t("int.jiraExportError") });
    } finally {
      setBusy(null);
    }
  }

  const jiraBusy = busy !== null;

  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-lg font-black text-blue-700">J</span>
        <div>
          <div className="font-semibold">Jira</div>
          <span className={`badge ${jira?.connected ? badgeCls.closed : "bg-slate-100 text-slate-600"}`}>
            {t(jira?.connected ? "int.connected" : "int.notConnected")}
          </span>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">{t("common.loading")}</p>
      ) : !jira || !jira.connected ? (
        <>
          <p className="text-xs text-slate-500">{t("int.jiraConnectHint")}</p>
          <form onSubmit={connectJira} className="space-y-2">
            <div>
              <label className="label" htmlFor="jira-site-url">
                {t("int.jiraSiteLabel")}
              </label>
              <input
                id="jira-site-url"
                type="url"
                autoComplete="off"
                className="input !py-1.5 text-sm"
                placeholder={t("int.jiraSitePlaceholder")}
                value={siteUrl}
                disabled={jiraBusy}
                onChange={(e) => setSiteUrl(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="jira-email">
                {t("int.jiraEmailLabel")}
              </label>
              <input
                id="jira-email"
                type="email"
                autoComplete="off"
                className="input !py-1.5 text-sm"
                placeholder={t("int.jiraEmailPlaceholder")}
                value={email}
                disabled={jiraBusy}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor="jira-api-token">
                {t("int.jiraTokenLabel")}
              </label>
              <input
                id="jira-api-token"
                type="password"
                autoComplete="off"
                className="input !py-1.5 text-sm"
                placeholder={t("int.jiraTokenPlaceholder")}
                value={token}
                disabled={jiraBusy}
                onChange={(e) => setToken(e.target.value)}
              />
            </div>
            <button type="submit" disabled={jiraBusy} className="btn-primary !py-1.5 text-xs">
              {t("int.jiraConnect")}
            </button>
          </form>
        </>
      ) : (
        <>
          <p className="rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">
            {t("int.jiraConnectedAs")
              .replace("{name}", jira.displayName || "")
              .replace("{host}", jira.host || "")}
          </p>

          <div>
            <label className="label" htmlFor="jira-project">
              {t("int.jiraProjectLabel")}
            </label>
            {projectsLoading ? (
              <p className="text-xs text-slate-500">{t("common.loading")}</p>
            ) : projects.length > 0 ? (
              <>
                <p className="mb-1 text-xs text-slate-500">{t("int.jiraProjectHint")}</p>
                <select
                  id="jira-project"
                  className="input !py-1.5 text-sm"
                  value={projectKey}
                  disabled={jiraBusy}
                  onChange={(e) => setProjectKey(e.target.value)}
                >
                  {projects.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name ? `${p.key} - ${p.name}` : p.key}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                {projectsError || t("int.jiraProjectsEmpty")}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={jiraBusy || projectsLoading || !projectKey}
              onClick={exportJira}
              className="btn-primary !py-1.5 text-xs"
            >
              {t("int.jiraExport")}
            </button>
            <button type="button" disabled={jiraBusy} onClick={disconnectJira} className="btn-danger !py-1.5 text-xs">
              {t("int.jiraDisconnect")}
            </button>
          </div>
        </>
      )}

      {notice ? (
        <p className={`rounded-lg p-2 text-xs ${notice.kind === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          {notice.text}
          {notice.pricing ? (
            <>
              {" "}
              <a href="/pricing" className="font-semibold underline">
                {t("pl.viewPlans")}
              </a>
            </>
          ) : null}
          {notice.url ? (
            <>
              {" "}
              <a href={notice.url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                {t("int.jiraOpenProject")}
              </a>
            </>
          ) : null}
          {notice.url2 ? (
            <>
              {" "}
              <a href={notice.url2} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
                {t("int.jiraOpenFirstIssue")}
              </a>
            </>
          ) : null}
        </p>
      ) : null}

      {savedUrl && jira?.connected && (!notice || !notice.url) ? (
        <p className="text-xs text-slate-600">
          {t("int.lastSync")}: {jiraConn?.lastSync ? new Date(jiraConn.lastSync).toLocaleString() : ""} ·{" "}
          <a href={savedUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 underline">
            {t("int.jiraOpenProject")}
          </a>
        </p>
      ) : null}
    </div>
  );
}
