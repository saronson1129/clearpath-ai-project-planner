"use client";

import { useMemo } from "react";
import { useI18n } from "@/components/I18nProvider";
import type { ScheduleResult } from "@/lib/engine";
import type { Workspace } from "@/lib/types";

const MS_DAY = 86400000;
const DAY_W = 16;
const ROW_H = 28;
const LABEL_W = 208;

function toT(iso: string): number {
  return new Date(`${iso}T00:00:00Z`).getTime();
}
function dayIndex(iso: string, minT: number): number {
  return Math.round((toT(iso) - minT) / MS_DAY);
}
function isoOf(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

type GanttProps = {
  ws: Workspace;
  schedule: ScheduleResult;
  /** When set, bars show the slipped schedule (amber) over the planned bars (gray). */
  slipSchedule?: ScheduleResult | null;
  selectedTaskId?: string | null;
  onSelectTask?: (id: string) => void;
};

export function Gantt({ ws, schedule, slipSchedule, selectedTaskId, onSelectTask }: GanttProps) {
  const { t } = useI18n();

  const model = useMemo(() => {
    const active = slipSchedule || schedule;
    const ts: number[] = [toT(schedule.projectStart)];
    for (const task of ws.tasks) {
      const s = active.tasks[task.id];
      if (s) {
        ts.push(toT(s.start), toT(s.finish));
      }
    }
    for (const m of ws.milestones) {
      if (m.date) ts.push(toT(m.date));
    }
    if (schedule.baselineProjectFinish) ts.push(toT(schedule.baselineProjectFinish));
    const minT = Math.min(...ts) - MS_DAY;
    const maxT = Math.max(...ts) + MS_DAY;
    const totalDays = Math.max(7, Math.round((maxT - minT) / MS_DAY) + 1);
    return { active, minT, totalDays, width: totalDays * DAY_W };
  }, [ws, schedule, slipSchedule]);

  const { active, minT, totalDays, width } = model;
  const rows = ws.tasks;
  const freeMilestones = ws.milestones.filter((m) => !m.taskId || !ws.tasks.some((x) => x.id === m.taskId));
  const totalRows = rows.length + freeMilestones.length;
  const chartH = totalRows * ROW_H;
  const rowY = (i: number) => i * ROW_H + ROW_H / 2;

  const xOf = (iso: string) => dayIndex(iso, minT) * DAY_W;

  // Month header groups and day ticks
  const months: { label: string; start: number; days: number }[] = [];
  for (let d = 0; d < totalDays; d++) {
    const dt = new Date(minT + d * MS_DAY);
    const key = `${dt.getUTCFullYear()}-${dt.getUTCMonth()}`;
    const last = months[months.length - 1];
    if (last && last.label === key) {
      last.days++;
    } else {
      months.push({ label: key, start: d, days: 1 });
    }
  }
  const monthName = (key: string) => {
    const [y, m] = key.split("-").map(Number);
    try {
      return new Intl.DateTimeFormat(undefined, { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m, 1)));
    } catch {
      return key;
    }
  };
  const dayStep = totalDays > 120 ? 14 : totalDays > 45 ? 7 : 1;
  const workingDays = ws.calendar?.workingDays || [1, 2, 3, 4, 5];
  const holidays = new Set(ws.calendar?.holidays || []);

  // Dependency arrows from the active (displayed) schedule
  const arrows: { key: string; d: string; color: string }[] = [];
  const taskIndex = new Map(rows.map((r, i) => [r.id, i]));
  for (const task of rows) {
    const si = taskIndex.get(task.id);
    if (si === undefined) continue;
    const succ = active.tasks[task.id];
    if (!succ) continue;
    for (const dep of task.dependencies) {
      const pi = taskIndex.get(dep.taskId);
      const pred = active.tasks[dep.taskId];
      if (pi === undefined || !pred) continue;
      let x1: number, x2: number;
      if (dep.type === "SS" || dep.type === "SF") x1 = xOf(pred.start);
      else x1 = xOf(pred.finish) + DAY_W;
      if (dep.type === "FF" || dep.type === "SF") x2 = xOf(succ.finish) + DAY_W;
      else x2 = xOf(succ.start);
      const y1 = rowY(pi);
      const y2 = rowY(si);
      const critical = schedule.tasks[task.id]?.critical && schedule.tasks[dep.taskId]?.critical;
      const color = slipSchedule ? "#d97706" : critical ? "#dc2626" : "#94a3b8";
      let d: string;
      if (x2 >= x1 + 10) {
        const midX = x1 + 8;
        d = `M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`;
      } else {
        // route back: go right a bit, vertical, then left to the target
        const rightX = Math.max(x1, x2) + 10;
        const leftX = Math.min(x1, x2) - 8;
        const startX = x1 >= x2 ? x1 : x1;
        d = `M ${startX} ${y1} H ${rightX} V ${y1 + (y2 >= y1 ? ROW_H / 2 - 3 : -(ROW_H / 2 - 3))} H ${leftX} V ${y2} H ${x2}`;
      }
      arrows.push({ key: `${dep.taskId}->${task.id}`, d, color });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-5 rounded-sm bg-brand-500" /> {t("plan.tasks")}</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-5 rounded-sm bg-red-500" /> {t("ui.critical")}</span>
        {slipSchedule ? <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-5 rounded-sm bg-amber-500" /> {t("ui.simulate")}</span> : null}
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-5 rounded-sm bg-slate-300" /> {t("ui.baseline")}</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rotate-45 bg-amber-500" /> {t("plan.milestones")}</span>
        <span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-5 bg-slate-100 ring-1 ring-slate-200" /> Weekend / holiday</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <div style={{ width: LABEL_W + width, minWidth: "100%" }}>
          {/* Header */}
          <div className="flex border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            <div className="sticky left-0 z-20 shrink-0 border-r border-slate-200 bg-slate-50 px-3 py-2" style={{ width: LABEL_W }}>
              {t("plan.task")}
            </div>
            <div className="relative" style={{ width, height: 42 }}>
              {months.map((m) => (
                <div key={m.label} className="absolute top-0 border-l border-slate-200 pl-1 pt-1" style={{ left: m.start * DAY_W, width: m.days * DAY_W }}>
                  {m.days * DAY_W > 42 ? monthName(m.label) : ""}
                </div>
              ))}
              {Array.from({ length: totalDays }, (_, d) => d).filter((d) => d % dayStep === 0).map((d) => {
                const dt = new Date(minT + d * MS_DAY);
                return (
                  <div key={d} className="absolute top-[21px] border-l border-slate-200 pl-0.5 pt-0.5 text-[9px] font-normal text-slate-400" style={{ left: d * DAY_W, height: 20 }}>
                    {dt.getUTCDate()}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Body */}
          <div className="relative flex">
            {/* Task labels */}
            <div className="sticky left-0 z-20 shrink-0 border-r border-slate-200 bg-white" style={{ width: LABEL_W }}>
              {rows.map((task) => {
                const s = active.tasks[task.id];
                const selected = selectedTaskId === task.id;
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => onSelectTask?.(task.id)}
                    className={`flex w-full items-center gap-1.5 border-b border-slate-100 px-2 text-left text-[11px] ${selected ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-700 hover:bg-slate-50"}`}
                    style={{ height: ROW_H }}
                    title={`${task.name} — ${s?.start || ""} → ${s?.finish || ""} (${task.duration}d), ${t("ui.totalFloat")}: ${s?.totalFloat ?? 0}`}
                  >
                    <span className="w-5 shrink-0 font-mono text-[10px] text-slate-400">{task.wbs}</span>
                    <span className="truncate">{task.name}</span>
                  </button>
                );
              })}
              {freeMilestones.map((m) => (
                <div key={m.id} className="flex items-center gap-1.5 border-b border-slate-100 px-2 text-[11px] text-amber-700" style={{ height: ROW_H }}>
                  <span className="w-5 shrink-0 font-mono text-[10px] text-slate-400">◆</span>
                  <span className="truncate">{m.name}</span>
                </div>
              ))}
            </div>

            {/* Chart area */}
            <div className="relative" style={{ width, height: chartH }}>
              {/* Grid: non-working day shading */}
              {Array.from({ length: totalDays }, (_, d) => {
                const dt = new Date(minT + d * MS_DAY);
                const wd = dt.getUTCDay();
                const isNon = !workingDays.includes(wd) || holidays.has(isoOf(minT + d * MS_DAY));
                return (
                  <div
                    key={d}
                    className={`absolute top-0 ${isNon ? "bg-slate-100/80" : ""} ${d % dayStep === 0 ? "border-l border-slate-100" : ""}`}
                    style={{ left: d * DAY_W, width: DAY_W, height: chartH }}
                  />
                );
              })}
              {/* Row lines */}
              {Array.from({ length: totalRows }, (_, i) => (
                <div key={i} className="absolute left-0 border-b border-slate-100" style={{ top: i * ROW_H, height: ROW_H, width }} />
              ))}
              {selectedTaskId && taskIndex.has(selectedTaskId) ? (
                <div className="absolute left-0 bg-brand-500/10" style={{ top: (taskIndex.get(selectedTaskId) || 0) * ROW_H, height: ROW_H, width }} />
              ) : null}

              {/* Dependency arrows */}
              <svg className="pointer-events-none absolute left-0 top-0" width={width} height={chartH}>
                <defs>
                  <marker id="cp-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 0 L 8 4 L 0 8 z" fill="context-stroke" />
                  </marker>
                </defs>
                {arrows.map((a) => (
                  <path key={a.key} d={a.d} fill="none" stroke={a.color} strokeWidth={1.2} markerEnd="url(#cp-arrow)" opacity={0.85} />
                ))}
              </svg>

              {/* Bars */}
              {rows.map((task, i) => {
                const s = active.tasks[task.id];
                if (!s) return null;
                const base = schedule.tasks[task.id];
                const x = xOf(s.start);
                const w = Math.max(DAY_W, xOf(s.finish) + DAY_W - x);
                const top = i * ROW_H + 7;
                const isCritical = base?.critical;
                const bg = slipSchedule ? "bg-amber-500" : isCritical ? "bg-red-500" : "bg-brand-500";
                const baseX = base ? xOf(base.start) : 0;
                const baseW = base ? Math.max(DAY_W, xOf(base.finish) + DAY_W - baseX) : 0;
                const overdue = task.progress < 100 && (base?.finish || task.finish) < isoOf(Date.now()) && !slipSchedule;
                return (
                  <div key={task.id}>
                    {/* Baseline (thin bar under the current bar) */}
                    {task.baselineStart && task.baselineFinish && !slipSchedule ? (
                      <div className="absolute rounded-sm bg-slate-300" style={{ left: xOf(task.baselineStart), width: Math.max(DAY_W, xOf(task.baselineFinish) + DAY_W - xOf(task.baselineStart)), top: top + 15, height: 3 }} title={`${t("ui.baseline")}: ${task.baselineStart} → ${task.baselineFinish}`} />
                    ) : null}
                    {/* Planned ghost when slip simulation is active */}
                    {slipSchedule && base ? (
                      <div className="absolute rounded-sm border border-slate-300 bg-slate-200" style={{ left: baseX, width: baseW, top, height: 13 }} title={`${t("ui.baseline")}: ${base.start} → ${base.finish}`} />
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onSelectTask?.(task.id)}
                      className={`absolute overflow-hidden rounded-sm ${bg} ${overdue ? "ring-2 ring-red-300" : ""} ${selectedTaskId === task.id ? "ring-2 ring-brand-700" : ""} ${slipSchedule ? "top-[9px] h-[11px]" : ""}`}
                      style={{ left: x, width: w, top: slipSchedule ? undefined : top, height: slipSchedule ? undefined : 13 }}
                      title={`${task.name}: ${s.start} → ${s.finish} · ${task.duration}d · ${t("ui.totalFloat")} ${s.totalFloat} · ${task.progress}%`}
                    >
                      {!slipSchedule && w > 34 ? <span className="px-1 text-[9px] font-semibold leading-[13px] text-white">{task.progress}%</span> : null}
                    </button>
                  </div>
                );
              })}

              {/* Milestones */}
              {ws.milestones.map((m) => {
                const idx = m.taskId ? taskIndex.get(m.taskId) : undefined;
                let row = idx;
                if (row === undefined) {
                  row = rows.length + Math.max(0, freeMilestones.findIndex((x) => x.id === m.id));
                }
                const mx = xOf(m.date) + DAY_W / 2;
                const my = row * ROW_H + 9;
                return (
                  <div
                    key={m.id}
                    className={`absolute h-3 w-3 rotate-45 border border-white ${m.status === "done" ? "bg-emerald-500" : m.status === "at_risk" ? "bg-red-500" : "bg-amber-500"}`}
                    style={{ left: mx - 6, top: my, zIndex: 5 }}
                    title={`◆ ${m.name}: ${m.date}`}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
