"use client";

import { useMemo, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { Gantt } from "@/components/Gantt";
import { Collapsible, ProgressBar, badgeCls, todayIso } from "@/components/ui";
import { simulateSlip, type SlipResult } from "@/lib/engine";
import { scheduleInputFromWorkspace, workspaceSchedule } from "@/lib/schedule";
import type { Dependency, DependencyType, Task } from "@/lib/types";
import type { TabProps } from "./types";

const DEP_TYPES: DependencyType[] = ["FS", "SS", "FF", "SF"];
const DEP_LABEL: Record<DependencyType, string> = { FS: "ui.depFS", SS: "ui.depSS", FF: "ui.depFF", SF: "ui.depSF" };

export function PlanTab({ ws, view, access, saveItem, patchItem, removeItem, setWorkspace }: TabProps) {
  const { t } = useI18n();
  // Members edit tasks only. Baseline and milestones are owner-only.
  const isOwner = access.role === "owner";
  const [editing, setEditing] = useState<Task | null>(null);
  const [slipTaskId, setSlipTaskId] = useState<string>("");
  const [slipDays, setSlipDays] = useState<number>(5);
  const [slipResult, setSlipResult] = useState<SlipResult | null>(null);
  const [selectedTask, setSelectedTask] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const schedule = useMemo(() => workspaceSchedule(ws), [ws]);
  const tasks = ws.tasks;
  const phases = useMemo(() => Array.from(new Set(tasks.map((x) => x.phase))), [tasks]);
  const viewName = useMemo(() => new Map(view.tasks.map((x) => [x.id, x.name])), [view.tasks]);
  const viewPhase = useMemo(() => new Map(view.tasks.map((x) => [x.id, x.phase])), [view.tasks]);

  const activeFinish = slipResult ? slipResult.newFinish : schedule.projectFinish;
  const baseFinish = schedule.baselineProjectFinish;

  function startEdit(taskId: string) {
    const original = ws.tasks.find((x) => x.id === taskId);
    if (!original) return;
    setEditing({ ...original, dependencies: original.dependencies.map((d) => ({ ...d })) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function saveEdit() {
    if (!editing) return;
    setBusy(true);
    const clean: Task = {
      ...editing,
      duration: Math.max(0, Math.round(Number(editing.duration) || 0)),
      progress: Math.max(0, Math.min(100, Math.round(Number(editing.progress) || 0))),
      dependencies: editing.dependencies.filter((d) => d.taskId && d.taskId !== editing.id),
    };
    await patchItem("tasks", editing.id, clean as unknown as Record<string, unknown>);
    setEditing(null);
    setSlipResult(null);
    setBusy(false);
  }

  async function addTask(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const f = new FormData(formEl);
    setBusy(true);
    const task: Record<string, unknown> = {
      wbs: String(tasks.length + 1),
      name: String(f.get("name") || "New task"),
      phase: String(f.get("phase") || "General"),
      assignee: String(f.get("assignee") || "Project Manager"),
      start: String(f.get("start") || ws.startDate || todayIso()),
      duration: Math.max(1, Number(f.get("duration")) || 1),
      durationType: f.get("durationType") === "calendar" ? "calendar" : "working",
      dependencies: f.getAll("deps").filter((d) => typeof d === "string").map((taskId) => ({ taskId, type: "FS", lag: 0 })),
      progress: 0,
    };
    const saved = await saveItem("tasks", task);
    if (saved) formEl.reset();
    setSlipResult(null);
    setBusy(false);
  }

  async function addMilestone(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const f = new FormData(formEl);
    const ms: Record<string, unknown> = {
      name: String(f.get("name") || "Milestone"),
      date: String(f.get("date") || todayIso()),
      status: "planned",
    };
    const saved = await saveItem("milestones", ms);
    if (saved) formEl.reset();
  }

  function runSlip(taskId?: string) {
    const id = taskId || slipTaskId || selectedTask || tasks[0]?.id;
    if (!id) return;
    setSlipTaskId(id);
    setSelectedTask(id);
    try {
      const res = simulateSlip(scheduleInputFromWorkspace(ws), id, Math.round(Number(slipDays) || 0));
      setSlipResult(res);
    } catch {
      setSlipResult(null);
    }
  }

  async function saveBaseline() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/workspaces/${ws.id}/baseline`, { method: "POST" });
      const data = await res.json();
      if (res.ok && data.workspace) {
        setWorkspace(data.workspace);
        setMessage(t("ui.baselineSaved"));
      }
    } finally {
      setBusy(false);
    }
  }

  async function addDep() {
    if (!editing) return;
    const other = tasks.find((x) => x.id !== editing.id && !editing.dependencies.some((d) => d.taskId === x.id));
    if (!other) return;
    const next: Dependency[] = [...editing.dependencies, { taskId: other.id, type: "FS", lag: 0 }];
    setEditing({ ...editing, dependencies: next });
  }

  function setDep(index: number, patch: Partial<Dependency>) {
    if (!editing) return;
    const next = editing.dependencies.map((d, i) => (i === index ? { ...d, ...patch } : d));
    setEditing({ ...editing, dependencies: next });
  }

  const depWbs = (id: string) => tasks.find((x) => x.id === id)?.wbs || "?";
  const slipTaskName = slipResult ? viewName.get(slipResult.taskId) || slipResult.taskId : "";
  const displaySchedule = slipResult ? slipResult.slipped : schedule;

  return (
    <div className="space-y-6">
      {/* Engine summary */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card !p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.finishDate")}</div>
          <div className={`mt-1 text-xl font-bold ${slipResult && slipResult.finishMoved ? "text-amber-600" : "text-slate-900"}`}>{activeFinish}</div>
          <div className="mt-1 text-xs text-slate-500">
            {baseFinish ? `${t("ui.baselineFinish")}: ${baseFinish}` : t("ui.noData")}
          </div>
        </div>
        <div className="card !p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.criticalPath")}</div>
          <div className="mt-1 text-xl font-bold text-red-600">{schedule.criticalPath.length} {t("plan.tasks").toLowerCase()}</div>
          <div className="mt-1 truncate text-xs text-slate-500" title={schedule.criticalPath.map(depWbs).join(" → ")}>
            WBS: {schedule.criticalPath.map(depWbs).join(" → ")}
          </div>
        </div>
        <div className="card !p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.finishVariance")}</div>
          <div className={`mt-1 text-xl font-bold ${schedule.finishVarianceDays > 0 ? "text-red-600" : "text-emerald-700"}`}>{schedule.finishVarianceDays} {t("ui.days")}</div>
          <div className="mt-1 text-xs text-slate-500">{t("ui.baseline")}: {ws.baselineSetAt ? ws.baselineSetAt.slice(0, 10) : "—"}</div>
        </div>
        <div className="card flex flex-col justify-between !p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("ui.baseline")}</div>
          {isOwner ? (
            <button onClick={saveBaseline} disabled={busy} className="btn-secondary mt-2 !py-1.5 text-xs">{t("ui.setBaseline")}</button>
          ) : (
            <span className="mt-2 text-xs text-slate-400">—</span>
          )}
        </div>
      </div>
      {message ? <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}
      {schedule.errors.length ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {schedule.errors.map((e, i) => <div key={i}>⚠ {e}</div>)}
        </div>
      ) : null}

      {/* Gantt + slip simulation */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 className="text-lg font-bold">{t("ui.gantt")}</h2>
        </div>
        <div className="card !p-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-56 flex-1">
              <label className="label" htmlFor="slip-task">{t("ui.slipTest")}</label>
              <select id="slip-task" className="input" value={slipTaskId || selectedTask || ""} onChange={(e) => { setSlipTaskId(e.target.value); setSelectedTask(e.target.value); }}>
                <option value="">—</option>
                {tasks.map((x) => (
                  <option key={x.id} value={x.id}>{x.wbs}. {viewName.get(x.id) || x.name}</option>
                ))}
              </select>
            </div>
            <div className="w-24">
              <label className="label" htmlFor="slip-days">{t("ui.slipDays")}</label>
              <input id="slip-days" type="number" min={0} max={90} className="input" value={slipDays} onChange={(e) => setSlipDays(Number(e.target.value))} />
            </div>
            <button onClick={() => runSlip()} className="btn-primary" disabled={!tasks.length}>{t("ui.simulate")}</button>
            {slipResult ? (
              <button onClick={() => setSlipResult(null)} className="btn-secondary">{t("ui.reset")}</button>
            ) : null}
          </div>

          {slipResult ? (
            <div className="mt-4 space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
              <div className="font-semibold text-amber-900">
                {t("ui.slipSummary").replace("{task}", slipTaskName).replace("{days}", String(slipResult.slipDays))}
              </div>
              <div className={slipResult.finishMoved ? "font-semibold text-red-700" : "text-emerald-700"}>
                {slipResult.finishMoved
                  ? t("ui.slipMoves").replace("{old}", slipResult.oldFinish).replace("{new}", slipResult.newFinish).replace("{days}", String(slipResult.finishShiftDays))
                  : t("ui.slipNoChange").replace("{date}", slipResult.oldFinish)}
              </div>
              {slipResult.movedTasks.length ? (
                <div className="overflow-x-auto">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-amber-800">{t("ui.movedTasks")}</div>
                  <table className="tbl !text-xs">
                    <thead>
                      <tr>
                        <th>{t("plan.wbs")}</th><th>{t("plan.task")}</th><th>{t("plan.start")}</th><th>{t("ui.finish")}</th><th>{t("ui.variance")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {slipResult.movedTasks.map((m) => (
                        <tr key={m.id}>
                          <td className="font-mono text-slate-500">{depWbs(m.id)}</td>
                          <td className="font-medium">{viewName.get(m.id) || m.id}</td>
                          <td>
                            <span className="text-slate-400 line-through">{m.oldStart}</span> → <span className="font-semibold">{m.newStart}</span>
                          </td>
                          <td>
                            <span className="text-slate-400 line-through">{m.oldFinish}</span> → <span className="font-semibold">{m.newFinish}</span>
                          </td>
                          <td className="font-semibold text-amber-800">+{m.shiftDays}d</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-xs text-amber-800">{t("ui.noMovedTasks")}</div>
              )}
            </div>
          ) : null}
        </div>

        <Gantt
          ws={view}
          schedule={schedule}
          slipSchedule={slipResult ? slipResult.slipped : null}
          selectedTaskId={selectedTask}
          onSelectTask={(id) => { setSelectedTask(id); setSlipTaskId(id); }}
        />
      </section>

      {/* Task editor */}
      {editing ? (
        <section className="card space-y-4 border-brand-300 ring-2 ring-brand-100">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">{t("common.edit")}: {viewName.get(editing.id) || editing.name}</h2>
            <button onClick={() => setEditing(null)} className="btn-secondary !py-1 text-xs">{t("common.cancel")}</button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="label">{t("plan.task")}</label>
              <input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("plan.wbs")}</label>
              <input className="input" value={editing.wbs} onChange={(e) => setEditing({ ...editing, wbs: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("plan.phase")}</label>
              <input className="input" list="phase-list" value={editing.phase} onChange={(e) => setEditing({ ...editing, phase: e.target.value })} />
              <datalist id="phase-list">{phases.map((p) => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className="label">{t("plan.assignee")}</label>
              <input className="input" value={editing.assignee} onChange={(e) => setEditing({ ...editing, assignee: e.target.value })} />
            </div>
            <div>
              <label className="label">{t("plan.start")}</label>
              <input type="date" className="input" value={editing.constraintStart || ""} onChange={(e) => setEditing({ ...editing, constraintStart: e.target.value || undefined })} />
              <div className="mt-1 text-[10px] text-slate-400">Engine: {editing.start} → {editing.finish}</div>
            </div>
            <div>
              <label className="label">{t("plan.days")}</label>
              <input type="number" min={0} className="input" value={editing.duration} onChange={(e) => setEditing({ ...editing, duration: Math.max(0, Number(e.target.value) || 0) })} />
            </div>
            <div>
              <label className="label">{t("ui.depType")}</label>
              <select className="input" value={editing.durationType || "working"} onChange={(e) => setEditing({ ...editing, durationType: e.target.value as Task["durationType"] })}>
                <option value="working">{t("ui.workingDays")}</option>
                <option value="calendar">{t("ui.calendarDays")}</option>
              </select>
            </div>
            <div>
              <label className="label">{t("plan.progress")}</label>
              <input type="number" min={0} max={100} className="input" value={editing.progress} onChange={(e) => setEditing({ ...editing, progress: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("ui.notes")}</label>
              <input className="input" value={editing.notes || ""} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">{t("plan.deps")}</label>
              <div className="space-y-2">
                {editing.dependencies.map((d, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-1.5">
                    <select className="input !w-56 !py-1.5 text-xs" value={d.taskId} onChange={(e) => setDep(i, { taskId: e.target.value })}>
                      {tasks.filter((x) => x.id !== editing.id).map((x) => (
                        <option key={x.id} value={x.id}>{x.wbs}. {viewName.get(x.id) || x.name}</option>
                      ))}
                    </select>
                    <select className="input !w-44 !py-1.5 text-xs" value={d.type} onChange={(e) => setDep(i, { type: e.target.value as DependencyType })}>
                      {DEP_TYPES.map((ty) => (
                        <option key={ty} value={ty}>{ty} — {t(DEP_LABEL[ty])}</option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1 text-xs text-slate-500">
                      {t("ui.lag")}
                      <input type="number" className="input !w-20 !py-1.5 text-xs" value={d.lag} onChange={(e) => setDep(i, { lag: Number(e.target.value) || 0 })} />
                    </label>
                    <button type="button" onClick={() => setEditing({ ...editing, dependencies: editing.dependencies.filter((_, j) => j !== i) })} className="btn-danger !px-2 !py-1 text-xs">{t("ui.remove")}</button>
                  </div>
                ))}
                <button type="button" onClick={addDep} className="btn-secondary !py-1 text-xs">+ {t("ui.addDependency")}</button>
              </div>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={saveEdit} disabled={busy} className="btn-primary">{t("common.save")}</button>
            <button onClick={() => setEditing(null)} className="btn-secondary">{t("common.cancel")}</button>
          </div>
        </section>
      ) : null}

      {/* Tasks table */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold">{t("plan.tasks")} ({tasks.length})</h2>

        <Collapsible label={t("plan.addTask")}>
          <form onSubmit={addTask} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="label">{t("plan.task")}</label>
              <input name="name" required className="input" />
            </div>
            <div>
              <label className="label">{t("plan.phase")}</label>
              <input name="phase" className="input" list="phase-list-add" defaultValue={phases[0] || "General"} />
              <datalist id="phase-list-add">{phases.map((p) => <option key={p} value={p} />)}</datalist>
            </div>
            <div>
              <label className="label">{t("plan.assignee")}</label>
              <input name="assignee" className="input" defaultValue="Project Manager" />
            </div>
            <div>
              <label className="label">{t("plan.start")}</label>
              <input name="start" type="date" className="input" defaultValue={ws.startDate || todayIso()} />
            </div>
            <div>
              <label className="label">{t("plan.days")}</label>
              <input name="duration" type="number" min={1} className="input" defaultValue={3} />
            </div>
            <div>
              <label className="label">{t("ui.depType")}</label>
              <select name="durationType" className="input">
                <option value="working">{t("ui.workingDays")}</option>
                <option value="calendar">{t("ui.calendarDays")}</option>
              </select>
            </div>
            <div>
              <label className="label">{t("plan.deps")} (FS)</label>
              <select name="deps" multiple className="input h-20">
                {tasks.map((x) => (
                  <option key={x.id} value={x.id}>{x.wbs}. {viewName.get(x.id) || x.name}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <button type="submit" disabled={busy} className="btn-primary">{t("common.add")}</button>
            </div>
          </form>
        </Collapsible>

        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("plan.wbs")}</th>
                <th>{t("plan.task")}</th>
                <th>{t("plan.phase")}</th>
                <th>{t("plan.assignee")}</th>
                <th>{t("plan.start")}</th>
                <th>{t("ui.finish")}</th>
                <th>{t("plan.days")}</th>
                <th>{t("plan.deps")}</th>
                <th>{t("ui.totalFloat")}</th>
                <th>{t("plan.progress")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {tasks.length === 0 ? (
                <tr><td colSpan={11} className="py-6 text-center text-slate-400">{t("dash.empty")}</td></tr>
              ) : null}
              {tasks.map((task) => {
                const s = displaySchedule.tasks[task.id];
                const base = schedule.tasks[task.id];
                const overdue = (base?.finish || task.finish) < todayIso() && task.progress < 100;
                const slipped = slipResult && (s?.start !== base?.start || s?.finish !== base?.finish);
                const crit = base?.critical;
                return (
                  <tr key={task.id} className={overdue ? "bg-red-50/50" : selectedTask === task.id ? "bg-brand-50/40" : undefined}>
                    <td className="font-mono text-xs text-slate-500">{task.wbs}</td>
                    <td className="min-w-56">
                      <button type="button" className="text-left font-medium hover:text-brand-700 hover:underline" onClick={() => { setSelectedTask(task.id); setSlipTaskId(task.id); }}>
                        {viewName.get(task.id) || task.name}
                      </button>
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {crit ? <span className="badge bg-red-100 text-red-700">{t("ui.critical")}</span> : null}
                        {task.durationType === "calendar" ? <span className="badge bg-sky-100 text-sky-800">{t("ui.calendarDays")}</span> : null}
                        {overdue ? <span className="badge bg-red-100 text-red-700">{t("status.atRisk")}</span> : null}
                        {slipped ? <span className="badge bg-amber-100 text-amber-800">+{s?.slipDays}d</span> : null}
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-slate-600">{viewPhase.get(task.id) || task.phase}</td>
                    <td className="whitespace-nowrap text-slate-600">{task.assignee}</td>
                    <td className="whitespace-nowrap text-slate-600">
                      {slipped ? <span className="mr-1 text-slate-400 line-through">{base?.start}</span> : null}
                      <span className={slipped ? "font-semibold text-amber-700" : ""}>{s?.start || task.start}</span>
                    </td>
                    <td className={`whitespace-nowrap ${overdue ? "font-semibold text-red-600" : "text-slate-600"}`}>
                      {slipped ? <span className="mr-1 text-slate-400 line-through">{base?.finish}</span> : null}
                      <span className={slipped ? "font-semibold text-amber-700" : ""}>{s?.finish || task.finish}</span>
                    </td>
                    <td className="text-slate-600">{task.duration}</td>
                    <td className="max-w-44 text-[11px] text-slate-500">
                      {task.dependencies.map((d) => `${depWbs(d.taskId)} ${d.type}${d.lag ? (d.lag > 0 ? `+${d.lag}` : d.lag) : ""}`).join(", ") || "—"}
                    </td>
                    <td className={`text-xs font-medium ${crit ? "text-red-600" : "text-slate-600"}`}>{base?.totalFloat ?? 0}</td>
                    <td className="w-28">
                      <div className="flex items-center gap-1">
                        <input
                          type="number" min={0} max={100}
                          className="input !w-16 !px-2 !py-1 text-xs"
                          defaultValue={task.progress}
                          key={`${task.id}-${task.progress}`}
                          onBlur={(e) => { const v = Math.max(0, Math.min(100, Number(e.target.value) || 0)); if (v !== task.progress) patchItem("tasks", task.id, { progress: v }); }}
                        />
                        <span className="text-xs text-slate-500">%</span>
                      </div>
                      <div className="mt-1"><ProgressBar value={task.progress} tone={task.progress >= 100 ? "good" : undefined} /></div>
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="flex gap-1">
                        <button onClick={() => startEdit(task.id)} className="btn-secondary !px-2 !py-1 text-xs">{t("common.edit")}</button>
                        <button onClick={async () => { await removeItem("tasks", task.id); setSlipResult(null); }} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Milestones */}
      <section className="space-y-4">
        <h2 className="text-lg font-bold">{t("plan.milestones")} ({ws.milestones.length})</h2>
        {isOwner ? (
          <Collapsible label={t("plan.addMilestone")}>
            <form onSubmit={addMilestone} className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <label className="label">{t("common.name")}</label>
                <input name="name" required className="input" />
              </div>
              <div>
                <label className="label">{t("common.date")}</label>
                <input name="date" type="date" required className="input" defaultValue={activeFinish || todayIso()} />
              </div>
              <div className="flex items-end">
                <button type="submit" className="btn-primary w-full">{t("common.add")}</button>
              </div>
            </form>
          </Collapsible>
        ) : null}
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t("common.name")}</th>
                <th>{t("common.date")}</th>
                <th>{t("common.status")}</th>
                <th>{t("common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {ws.milestones.length === 0 ? (
                <tr><td colSpan={4} className="py-5 text-center text-slate-400">{t("dash.empty")}</td></tr>
              ) : null}
              {ws.milestones.map((m) => (
                <tr key={m.id}>
                  <td className="font-medium">◆ {view.milestones.find((x) => x.id === m.id)?.name || m.name}</td>
                  <td className="whitespace-nowrap">{m.date}</td>
                  <td>
                    {isOwner ? (
                      <select className="input !w-36 !py-1 text-xs" value={m.status} onChange={(e) => patchItem("milestones", m.id, { status: e.target.value })}>
                        <option value="planned">{t("status.planned")}</option>
                        <option value="at_risk">{t("status.atRisk")}</option>
                        <option value="done">{t("status.done")}</option>
                      </select>
                    ) : (
                      <span className={`badge ${badgeCls[m.status] || ""}`}>
                        {m.status === "planned" ? t("status.planned") : m.status === "at_risk" ? t("status.atRisk") : t("status.done")}
                      </span>
                    )}
                  </td>
                  <td>
                    {isOwner ? (
                      <button onClick={() => removeItem("milestones", m.id)} className="btn-danger !px-2 !py-1 text-xs">{t("common.delete")}</button>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
