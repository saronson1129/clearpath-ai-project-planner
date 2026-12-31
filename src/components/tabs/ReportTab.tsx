"use client";

import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { PlanBlocked, fileExportBlockKey, usePlanAccess } from "@/components/PlanNotice";
import { ProgressBar, Stat, badgeCls, money } from "@/components/ui";
import type { StatusReport } from "@/lib/report";
import type { TabProps } from "./types";

export function ReportTab({ ws }: TabProps) {
  const { t } = useI18n();
  const [report, setReport] = useState<StatusReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [blockedKey, setBlockedKey] = useState<string | null>(null);
  const access = usePlanAccess();

  const lang = ws.outputLanguage || "en";
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/report?lang=${lang}`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setReport(data.report);
      }
    } finally {
      setLoading(false);
    }
  }, [ws.id, lang]);

  useEffect(() => {
    load();
  }, [load]);

  function download(type: string, format: string) {
    const key = fileExportBlockKey(access);
    if (key) {
      setBlockedKey(key);
      return;
    }
    setBlockedKey(null);
    window.location.href = `/api/workspaces/${ws.id}/export?type=${type}&format=${format}&lang=${lang}`;
  }

  if (loading && !report) return <p className="text-sm text-slate-500">{t("common.loading")}</p>;
  if (!report) return <p className="text-sm text-slate-500">{t("common.error")}</p>;

  const healthTone = report.health === "on_track" ? "good" : report.health === "at_risk" ? "warn" : "bad";
  const healthLabel = report.health === "on_track" ? t("rep.onTrack") : report.health === "at_risk" ? t("rep.atRisk") : t("rep.offTrack");
  const cur = report.budget.currency;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{t("rep.title")}</h2>
          <p className="text-xs text-slate-500">{report.generatedAt} · {report.workspaceName} · {report.client}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={load} className="btn-secondary text-xs">↻ {t("common.loading").replace("...", "")}</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("report", "xlsx")}>{t("rep.exportXlsx")}</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("report", "pdf")}>PDF</button>
          <button type="button" className="btn-secondary text-xs" onClick={() => download("report", "csv")}>CSV</button>
          <button type="button" className="btn-primary text-xs" onClick={() => download("report", "docx")}>{t("rep.exportDocx")}</button>
        </div>
      </div>

      {blockedKey ? <PlanBlocked messageKey={blockedKey} /> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={t("rep.health")} value={healthLabel} tone={healthTone} />
        <Stat label={t("plan.progress")} value={`${report.schedule.percentComplete}%`} hint={`${report.schedule.tasksDone}/${report.schedule.tasksTotal} ${t("plan.tasks").toLowerCase()}`} />
        <Stat label={t("bud.spent")} value={money(report.budget.actual, cur)} hint={`${report.budget.spentPct}% / ${money(report.budget.planned, cur)}`} tone={report.budget.actual > report.budget.planned ? "bad" : "default"} />
        <Stat label={t("rep.budget")} value={money(report.budget.remaining, cur)} hint={t("bud.remaining")} tone={report.budget.remaining < 0 ? "bad" : "good"} />
      </div>

      <div className="card space-y-2">
        <div className="flex justify-between text-xs text-slate-500">
          <span>{t("plan.start")}: {report.schedule.start}</span>
          <span>{t("plan.end")}: {report.schedule.projectedEnd}</span>
        </div>
        <ProgressBar value={report.schedule.percentComplete} tone={healthTone === "bad" ? "bad" : healthTone === "warn" ? "warn" : "good"} />
        <div className="grid grid-cols-3 gap-2 pt-2 text-center text-xs text-slate-600">
          <div><div className="text-lg font-bold text-slate-900">{report.schedule.tasksDone}</div>{t("status.done")}</div>
          <div><div className="text-lg font-bold text-slate-900">{report.schedule.tasksInProgress}</div>{t("plan.progress")}</div>
          <div><div className="text-lg font-bold text-slate-900">{report.schedule.tasksNotStarted}</div>{t("status.planned")}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-2">
          <h3 className="font-semibold">{t("rep.highlights")}</h3>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {report.highlights.map((h, i) => (
              <li key={i} className="flex gap-2"><span className="text-brand-600">•</span><span>{h}</span></li>
            ))}
          </ul>
        </div>
        <div className="card space-y-2">
          <h3 className="font-semibold">{t("rep.nextSteps")}</h3>
          <ul className="space-y-1.5 text-sm text-slate-700">
            {report.nextSteps.map((h, i) => (
              <li key={i} className="flex gap-2"><span className="text-brand-600">→</span><span>{h}</span></li>
            ))}
          </ul>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <h3 className="font-semibold">{t("plan.milestones")}</h3>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr><th>{t("common.name")}</th><th>{t("common.date")}</th><th>{t("common.status")}</th></tr>
              </thead>
              <tbody>
                {report.milestones.length === 0 ? (
                  <tr><td colSpan={3} className="py-4 text-center text-slate-400">{t("dash.empty")}</td></tr>
                ) : null}
                {report.milestones.map((m, i) => (
                  <tr key={i}>
                    <td className="font-medium">◆ {m.name}</td>
                    <td className="whitespace-nowrap">{m.date}</td>
                    <td><span className={`badge ${badgeCls[m.status] || "bg-slate-100 text-slate-700"}`}>{m.status === "at_risk" ? t("status.atRisk") : m.status === "done" ? t("status.done") : t("status.planned")}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-2">
          <h3 className="font-semibold">CRAID</h3>
          <div className="card grid grid-cols-2 gap-3 !p-4 text-sm sm:grid-cols-3">
            <div><div className="text-2xl font-bold">{report.craid.openRisks}</div><div className="text-xs text-slate-500">{t("type.risk")}</div></div>
            <div><div className="text-2xl font-bold">{report.craid.openIssues}</div><div className="text-xs text-slate-500">{t("type.issue")}</div></div>
            <div><div className="text-2xl font-bold">{report.craid.openDependencies}</div><div className="text-xs text-slate-500">{t("type.dependency")}</div></div>
            <div><div className="text-2xl font-bold">{report.craid.openConstraints}</div><div className="text-xs text-slate-500">{t("type.constraint")}</div></div>
            <div><div className="text-2xl font-bold">{report.craid.openAssumptions}</div><div className="text-xs text-slate-500">{t("type.assumption")}</div></div>
            <div><div className="text-2xl font-bold">{report.comms.total}</div><div className="text-xs text-slate-500">{t("com.log")}</div></div>
          </div>
          {report.craid.highRisks.length ? (
            <div className="card !p-4 text-sm">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("rep.health")}: {t("level.high")} {t("type.risk")}</div>
              <ul className="space-y-1">
                {report.craid.highRisks.map((r, i) => (
                  <li key={i}>• {r.title} <span className="text-slate-500">({r.owner})</span></li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
