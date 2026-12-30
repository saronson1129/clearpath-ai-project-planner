"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { ProgressBar, Stat, badgeCls, money } from "@/components/ui";
import { workspaceSchedule } from "@/lib/schedule";
import type { StatusReport } from "@/lib/report";
import type { TabProps } from "./types";

/** Executive Dashboard: project health, open CRAID items, money and schedule indicators. */
export function ExecTab({ ws, view }: TabProps) {
  const { t } = useI18n();
  const [report, setReport] = useState<StatusReport | null>(null);
  const [loading, setLoading] = useState(true);
  const schedule = useMemo(() => workspaceSchedule(ws), [ws]);
  const lang = ws.outputLanguage || "en";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/report?lang=${lang}`, { cache: "no-store" });
      if (res.ok) setReport((await res.json()).report);
    } finally {
      setLoading(false);
    }
  }, [ws.id, lang]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !report) return <p className="text-sm text-slate-500">{t("common.loading")}</p>;
  if (!report) return <p className="text-sm text-slate-500">{t("common.error")}</p>;

  const healthTone = report.health === "on_track" ? "good" : report.health === "at_risk" ? "warn" : "bad";
  const healthLabel = report.health === "on_track" ? t("rep.onTrack") : report.health === "at_risk" ? t("rep.atRisk") : t("rep.offTrack");
  const cur = report.budget.currency;
  const today = new Date().toISOString().slice(0, 10);
  const nextMilestone = [...view.milestones].filter((m) => m.status !== "done" && m.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const openCraid = view.craid.filter((c) => c.status !== "closed");
  const highRisks = openCraid.filter((c) => c.type === "risk" && (c.impact === "high" || c.probability === "high"));
  const overdueTasks = view.tasks.filter((task) => task.progress < 100 && (schedule.tasks[task.id]?.finish || task.finish) < today);
  const criticalTasks = view.tasks.filter((task) => schedule.tasks[task.id]?.critical);
  const overdueMilestones = view.milestones.filter((m) => m.status !== "done" && m.date < today);
  const milestonesDone = view.milestones.filter((m) => m.status === "done").length;
  const openTotal = openCraid.length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 className="text-lg font-bold">{t("ui.tabDashboard")}</h2>
        <span className="text-xs text-slate-500">{report.generatedAt} · {report.workspaceName} · {report.client}</span>
      </div>

      {/* Health + reasons */}
      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.projectHealth")}</div>
            <div className={`mt-1 text-3xl font-extrabold ${report.health === "on_track" ? "text-emerald-700" : report.health === "at_risk" ? "text-amber-600" : "text-red-600"}`}>
              {healthLabel}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="badge bg-slate-100 text-slate-700">{ws.methodology ? String(ws.methodology).toUpperCase() : "WATERFALL"}</span>
            <span className="badge bg-slate-100 text-slate-700">{ws.calendar ? formatCalendar(ws.calendar.workingDays) : "Mon–Fri"}</span>
            <span className="badge bg-slate-100 text-slate-700">{t("ui.outputLanguage")}: {String(lang).toUpperCase()}</span>
          </div>
        </div>
        <ul className="space-y-1 text-sm text-slate-700">
          {report.healthReasons.map((r, i) => (
            <li key={i} className="flex gap-2"><span className={healthTone === "bad" ? "text-red-600" : healthTone === "warn" ? "text-amber-600" : "text-emerald-600"}>•</span><span>{r}</span></li>
          ))}
        </ul>
        <ProgressBar value={report.schedule.percentComplete} tone={healthTone === "bad" ? "bad" : healthTone === "warn" ? "warn" : "good"} />
        <div className="flex justify-between text-xs text-slate-500">
          <span>{t("plan.progress")}: {report.schedule.percentComplete}%</span>
          <span>{report.schedule.tasksDone}/{report.schedule.tasksTotal} {t("plan.tasks").toLowerCase()}</span>
        </div>
      </div>

      {/* Schedule indicators */}
      <section className="space-y-3">
        <h3 className="font-semibold text-slate-700">{t("ui.schedule")}</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t("ui.finishDate")} value={schedule.projectFinish} hint={schedule.baselineProjectFinish ? `${t("ui.baselineFinish")}: ${schedule.baselineProjectFinish}` : t("ui.noData")} />
          <Stat label={t("ui.finishVariance")} value={`${schedule.finishVarianceDays} ${t("ui.days")}`} tone={schedule.finishVarianceDays > 0 ? "bad" : "good"} hint={t("ui.baseline")} />
          <Stat label={t("ui.criticalTasks")} value={String(criticalTasks.length)} tone={criticalTasks.length ? "warn" : "good"} hint={t("ui.criticalPath")} />
          <Stat label={t("ui.overdueTasks")} value={String(overdueTasks.length)} tone={overdueTasks.length ? "bad" : "good"} hint={`${overdueMilestones.length} ${t("plan.milestones").toLowerCase()} ${t("status.atRisk").toLowerCase()}`} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="card !p-4 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.nextMilestone")}</div>
            {nextMilestone ? (
              <div className="mt-1 font-medium">◆ {nextMilestone.name} <span className="ml-1 text-slate-500">({nextMilestone.date})</span></div>
            ) : (
              <div className="mt-1 text-slate-500">{t("ui.nextMilestoneNone")}</div>
            )}
          </div>
          <div className="card !p-4 text-sm">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.milestonesDone")}</div>
            <div className="mt-1 font-medium">{milestonesDone} / {view.milestones.length}</div>
          </div>
        </div>
      </section>

      {/* CRAID indicators */}
      <section className="space-y-3">
        <h3 className="font-semibold text-slate-700">{t("ui.openCraid")} ({openTotal})</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(["risk", "issue", "constraint", "assumption", "dependency"] as const).map((ty) => {
            const n = openCraid.filter((c) => c.type === ty).length;
            return (
              <div key={ty} className="card !p-4">
                <span className={`badge ${badgeCls[ty]}`}>{t(`type.${ty}` as const)}</span>
                <div className="mt-2 text-2xl font-bold">{n}</div>
              </div>
            );
          })}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="card space-y-2">
            <h4 className="text-sm font-semibold">{t("ui.highRisks")} ({highRisks.length})</h4>
            {highRisks.length === 0 ? <p className="text-sm text-slate-500">{t("ui.noData")}</p> : (
              <ul className="space-y-1.5 text-sm text-slate-700">
                {highRisks.slice(0, 5).map((r) => (
                  <li key={r.id} className="flex gap-2"><span className="text-red-600">•</span><span><strong>{r.title}</strong> <span className="text-slate-500">({r.owner})</span></span></li>
                ))}
              </ul>
            )}
          </div>
          <div className="card space-y-2">
            <h4 className="text-sm font-semibold">{t("type.issue")} ({openCraid.filter((c) => c.type === "issue").length})</h4>
            {openCraid.filter((c) => c.type === "issue").length === 0 ? <p className="text-sm text-slate-500">{t("ui.noData")}</p> : (
              <ul className="space-y-1.5 text-sm text-slate-700">
                {openCraid.filter((c) => c.type === "issue").slice(0, 5).map((r) => (
                  <li key={r.id} className="flex gap-2"><span className="text-orange-500">•</span><span><strong>{r.title}</strong> <span className="text-slate-500">({r.owner})</span></span></li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      {/* Money indicators */}
      <section className="space-y-3">
        <h3 className="font-semibold text-slate-700">{t("ui.money")} ({cur})</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label={t("ui.totalBudget")} value={money(report.budget.planned, cur)} />
          <Stat label={t("ui.spentBudget")} value={money(report.budget.actual, cur)} tone={report.budget.actual > report.budget.planned ? "bad" : "default"} />
          <Stat label={t("ui.remainingBudget")} value={money(report.budget.remaining, cur)} tone={report.budget.remaining < 0 ? "bad" : "good"} />
          <Stat label={t("ui.percentSpent")} value={`${report.budget.spentPct}%`} tone={report.budget.spentPct > 100 ? "bad" : report.budget.spentPct > 80 ? "warn" : "good"} />
        </div>
        <div className="card !p-4">
          <div className="mb-2 flex justify-between text-xs text-slate-500">
            <span>{t("ui.spentBudget")} / {t("ui.totalBudget")}</span>
            <span>{report.budget.spentPct}%</span>
          </div>
          <ProgressBar value={report.budget.spentPct} tone={report.budget.spentPct > 100 ? "bad" : report.budget.spentPct > 80 ? "warn" : "good"} />
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {report.budget.byCategory.map((c) => {
              const pct = c.planned ? Math.round((c.actual / c.planned) * 100) : 0;
              return (
                <div key={c.category} className="rounded-lg border border-slate-100 p-2">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{c.category}</span>
                    <span className="text-slate-500">{money(c.actual, cur)} / {money(c.planned, cur)}</span>
                  </div>
                  <div className="mt-1"><ProgressBar value={pct} tone={pct > 100 ? "bad" : pct > 80 ? "warn" : "good"} /></div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Communications */}
      <section className="grid gap-3 sm:grid-cols-2">
        <div className="card !p-4 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.communications")}</div>
          <div className="mt-1 text-2xl font-bold">{report.comms.total}</div>
          <div className="text-xs text-slate-500">
            {view.stakeholders.length} {t("com.stakeholders").toLowerCase()}
            {report.comms.lastSubject ? ` · ${report.comms.lastSubject} (${report.comms.lastDate})` : ""}
          </div>
        </div>
        <div className="card flex flex-col justify-center !p-4 text-sm">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ws.brief")}</div>
          <p className="mt-1 line-clamp-2 text-slate-700">{view.brief}</p>
        </div>
      </section>
    </div>
  );
}

function formatCalendar(workingDays: number[]): string {
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return workingDays.map((d) => names[d] ?? "").join(", ");
}
