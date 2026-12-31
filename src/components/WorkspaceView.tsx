"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { PlanBlocked, fileExportBlockKey, planErrorKey, usePlanAccess } from "@/components/PlanNotice";
import { ExecTab } from "@/components/tabs/ExecTab";
import { PlanTab } from "@/components/tabs/PlanTab";
import { CraidTab } from "@/components/tabs/CraidTab";
import { BudgetTab } from "@/components/tabs/BudgetTab";
import { ReportTab } from "@/components/tabs/ReportTab";
import { CommsTab } from "@/components/tabs/CommsTab";
import { IntegrationsTab } from "@/components/tabs/IntegrationsTab";
import { TeamTab } from "@/components/tabs/TeamTab";
import type { WorkspaceAccessInfo } from "@/lib/teamAccess";
import { localizeWorkspace } from "@/lib/translate";
import { LANGUAGES, LANGUAGE_NAMES, type Collection, type Language, type Workspace } from "@/lib/types";

type TabKey = "dashboard" | "plan" | "craid" | "budget" | "comms" | "report" | "integrations" | "team";

const TABS: { key: TabKey; label: string }[] = [
  { key: "dashboard", label: "ui.tabDashboard" },
  { key: "plan", label: "ws.tabPlan" },
  { key: "craid", label: "ws.tabCraid" },
  { key: "budget", label: "ws.tabBudget" },
  { key: "comms", label: "ws.tabComms" },
  { key: "report", label: "ws.tabReport" },
  { key: "integrations", label: "ws.tabIntegrations" },
  { key: "team", label: "team.tabLabel" },
];

function applyUpsert(ws: Workspace, collection: Collection, item: Record<string, unknown>): Workspace {
  const list = [...(ws[collection] as unknown as Record<string, unknown>[])];
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx >= 0) list[idx] = { ...list[idx], ...item };
  else list.push(item);
  return { ...ws, [collection]: list } as unknown as Workspace;
}

export function WorkspaceView({ ws, setWs, access: wsAccess }: { ws: Workspace; setWs: React.Dispatch<React.SetStateAction<Workspace | null>>; access: WorkspaceAccessInfo }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [blockedKey, setBlockedKey] = useState<string | null>(null);
  const access = usePlanAccess();
  const isOwner = wsAccess.role === "owner";
  // Team members use the owner's Team plan on the server, so their own plan does not block exports.
  const exportBlockKey = isOwner ? fileExportBlockKey(access) : null;
  // Team tab: Team owners only. Integrations use the owner's tool accounts: owner only.
  const tabs = TABS.filter((x) => (x.key === "team" ? wsAccess.canManageTeam : x.key === "integrations" ? isOwner : true));

  const outLang: Language = (ws.outputLanguage || "en") as Language;
  const view = useMemo(() => localizeWorkspace(ws, outLang), [ws, outLang]);

  async function saveItem(collection: Collection, item: Record<string, unknown>) {
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/items/${collection}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.workspace) setWs(data.workspace);
      else setWs((prev) => (prev ? applyUpsert(prev, collection, data.item) : prev));
      return data.item as Record<string, unknown>;
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed" ? e.message : t("common.error"));
      return null;
    }
  }

  async function patchItem(collection: Collection, id: string, patch: Record<string, unknown>) {
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/items/${collection}/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      if (data.workspace) setWs(data.workspace);
      else setWs((prev) => (prev ? applyUpsert(prev, collection, data.item) : prev));
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed" ? e.message : t("common.error"));
    }
  }

  async function removeItem(collection: Collection, id: string) {
    if (!window.confirm(t("common.confirmDelete"))) return;
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/items/${collection}/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error("Failed");
      if (data.workspace) {
        setWs(data.workspace);
      } else {
        setWs((prev) => {
          if (!prev) return prev;
          const list = (prev[collection] as unknown as Record<string, unknown>[]).filter((x) => x.id !== id);
          return { ...prev, [collection]: list } as unknown as Workspace;
        });
      }
    } catch {
      setError(t("common.error"));
    }
  }

  async function changeOutputLanguage(lang: Language) {
    setError(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputLanguage: lang }),
      });
      const data = await res.json();
      if (res.ok && data.workspace) setWs(data.workspace);
    } catch {
      setError(t("common.error"));
    }
  }

  async function copyJson() {
    setMessage(null);
    const key = exportBlockKey;
    if (key) {
      setBlockedKey(key);
      return;
    }
    setBlockedKey(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/export?format=json`, { cache: "no-store" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const pk = planErrorKey(data.code, data.plan);
        if (pk) setBlockedKey(pk);
        else setError(data.error || t("common.error"));
        return;
      }
      const text = await res.text();
      await navigator.clipboard.writeText(text);
      setMessage(t("ui.jsonCopied"));
      setTimeout(() => setMessage(null), 3000);
    } catch {
      setError(t("common.error"));
    }
  }

  const applyLocal = (collection: Collection, item: Record<string, unknown>) => setWs((prev) => (prev ? applyUpsert(prev, collection, item) : prev));
  const props = { ws, access: wsAccess, view, saveItem, patchItem, removeItem, applyLocal, setWorkspace: (next: Workspace) => setWs(next) };
  function download(type: string, format: string) {
    const key = exportBlockKey;
    if (key) {
      setBlockedKey(key);
      return;
    }
    setBlockedKey(null);
    window.location.href = `/api/workspaces/${ws.id}/export?type=${type}&format=${format}&lang=${outLang}`;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/dashboard" className="text-sm text-brand-700 hover:underline">
            ← {t("ws.back")}
          </Link>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{ws.name}</h1>
          <p className="text-sm text-slate-500">
            {t("dash.client")}: {ws.client} · {t("dash.startDate")}: {ws.startDate} · {ws.currency} · {String(ws.methodology || "waterfall")}
          </p>
        </div>
        {isOwner ? (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="out-lang">{t("ui.outputLanguage")}</label>
            <select id="out-lang" className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm" value={outLang} onChange={(e) => changeOutputLanguage(e.target.value as Language)}>
              {LANGUAGES.map((l) => (
                <option key={l} value={l}>{LANGUAGE_NAMES[l]}</option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {!isOwner ? (
        <p className="rounded-lg bg-brand-50 p-3 text-xs text-brand-800">
          {t("team.memberNote").replace("{email}", wsAccess.ownerEmail || "—")}
        </p>
      ) : null}

      {ws.brief ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <span className="mr-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{t("ws.brief")}</span>
          {view.brief}
        </div>
      ) : null}

      {/* Exports (all use the output language; IDs, dates, durations stay the same) */}
      <div className="card !p-4">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("common.export")} — {t("ui.exportHint")}</div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary text-xs" onClick={() => download("plan", "xlsx")}>⬇ {t("exp.plan")} · Excel .xlsx</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("plan", "csv")}>⬇ {t("exp.plan")} · CSV</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("plan", "docx")}>⬇ {t("exp.plan")} · Word .docx</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("plan", "pdf")}>⬇ {t("exp.plan")} · PDF</button>
          <button type="button" className="btn-primary text-xs" onClick={() => download("plan", "xml")}>⬇ {t("exp.plan")} · MS Project .xml</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("craid", "xlsx")}>⬇ CRAID .xlsx</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("craid", "csv")}>⬇ CRAID .csv</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("craid", "pdf")}>⬇ CRAID .pdf</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("report", "pdf")}>⬇ {t("exp.report")} .pdf</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("json", "json")}>⬇ {t("ui.jsonSchema")} .json</button>
          <button type="button" onClick={copyJson} className="btn-secondary text-xs">⧉ {t("ui.copyJson")}</button>
        </div>
        {blockedKey ? <PlanBlocked messageKey={blockedKey} /> : null}
        {message ? <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs text-emerald-800">{message}</p> : null}
      </div>

      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((x) => (
          <button
            key={x.key}
            onClick={() => setTab(x.key)}
            className={`-mb-px rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === x.key ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800"
            }`}
          >
            {t(x.label)}
          </button>
        ))}
      </div>

      {error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}

      {tab === "dashboard" && <ExecTab {...props} />}
      {tab === "plan" && <PlanTab {...props} />}
      {tab === "craid" && <CraidTab {...props} />}
      {tab === "budget" && <BudgetTab {...props} />}
      {tab === "comms" && <CommsTab {...props} />}
      {tab === "report" && <ReportTab {...props} />}
      {tab === "integrations" && isOwner && <IntegrationsTab {...props} />}
      {tab === "team" && wsAccess.canManageTeam && <TeamTab {...props} />}
    </div>
  );
}
