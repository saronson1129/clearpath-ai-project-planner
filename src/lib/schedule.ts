/** Helpers that connect a Workspace to the scheduling engine. Dates come only from the engine. */
import { computeSchedule, type ScheduleInput, type ScheduleResult } from "./engine";
import { normalizeCalendar, type Methodology, type Task, type Workspace } from "./types";

export function scheduleInputFromWorkspace(ws: Workspace, slip?: Record<string, number>, projectFinish?: string): ScheduleInput {
  return {
    tasks: ws.tasks.map((t) => ({
      id: t.id,
      duration: t.duration,
      durationType: t.durationType || "working",
      dependencies: t.dependencies,
      constraintStart: t.constraintStart,
      baselineStart: t.baselineStart,
      baselineFinish: t.baselineFinish,
    })),
    calendar: normalizeCalendar(ws.calendar),
    projectStart: ws.startDate,
    projectFinish,
    slip,
  };
}

export function workspaceSchedule(ws: Workspace): ScheduleResult {
  return computeSchedule(scheduleInputFromWorkspace(ws));
}

/**
 * Recalculate all task dates, milestone dates and schedule variance from the engine.
 * Returns a new workspace. Task ids, dependencies, durations and progress are preserved.
 */
export function scheduleWorkspace(ws: Workspace): { workspace: Workspace; result: ScheduleResult } {
  const result = computeSchedule(scheduleInputFromWorkspace(ws));
  const tasks: Task[] = ws.tasks.map((t) => {
    const s = result.tasks[t.id];
    if (!s) return t;
    return { ...t, start: s.start, finish: s.finish };
  });
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const milestones = ws.milestones.map((m) => {
    const linked = m.taskId ? byId.get(m.taskId) : undefined;
    return linked ? { ...m, date: linked.finish } : m;
  });
  return { workspace: { ...ws, tasks, milestones }, result };
}

/** Save the current schedule as the baseline (used for schedule variance). */
export function setBaseline(ws: Workspace): Workspace {
  const { workspace } = scheduleWorkspace(ws);
  const tasks = workspace.tasks.map((t) => ({ ...t, baselineStart: t.start, baselineFinish: t.finish }));
  return { ...workspace, tasks, baselineSetAt: new Date().toISOString() };
}

/** Give a new task a baseline equal to its current planned dates when a baseline already exists. */
export function stampBaseline(ws: Workspace, task: Task): Task {
  if (ws.baselineSetAt && !task.baselineStart) {
    const result = computeSchedule({ ...scheduleInputFromWorkspace(ws), tasks: [...scheduleInputFromWorkspace(ws).tasks, { id: task.id, duration: task.duration, durationType: task.durationType || "working", dependencies: task.dependencies, constraintStart: task.constraintStart }] });
    const s = result.tasks[task.id];
    if (s) return { ...task, baselineStart: s.start, baselineFinish: s.finish };
  }
  return task;
}

export function methodologyLabel(m?: Methodology | string): string {
  const v = String(m || "waterfall");
  return v.charAt(0).toUpperCase() + v.slice(1);
}
