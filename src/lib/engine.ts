/**
 * ClearPath scheduling engine (pure, deterministic, no I/O).
 *
 * The engine alone computes dates. Planners (rules or AI) only propose tasks,
 * durations and dependency links. Dates are never taken from generated text.
 *
 * Rules:
 * - Dates are ISO days (YYYY-MM-DD), handled in UTC days since 1970-01-01.
 * - A task has a duration in days (inclusive: duration 3 starting Monday ends Wednesday).
 *   Duration 0 is a milestone (start = finish).
 * - durationType "working" counts only working days (calendar.workingDays that are not
 *   holidays). durationType "calendar" counts every day, including weekends and holidays.
 * - Dependency types (predecessor P -> successor S):
 *     FS: S.start = P.finish + 1 + lag      (finish to start, the default)
 *     SS: S.start = P.start + lag
 *     FF: S.finish = P.finish + lag
 *     SF: S.finish = P.start + lag
 *   Lag is counted in the day type of the successor (working days for working tasks,
 *   calendar days for calendar tasks). Negative lag means lead (overlap).
 * - Forward pass gives early start/finish. Backward pass from the project finish gives
 *   late start/finish. Total float = allowed days between early start and late start.
 *   A task is critical when total float is 0.
 * - A slip of N days pushes a task's earliest start by N of its working/calendar days
 *   and the engine recalculates everything downstream.
 */

export type DayType = "working" | "calendar";
export type DependencyType = "FS" | "SS" | "FF" | "SF";
export type Dependency = { taskId: string; type: DependencyType; lag: number };

export type CalendarConfig = {
  /** 0 = Sunday, 1 = Monday ... 6 = Saturday */
  workingDays: number[];
  /** ISO dates (YYYY-MM-DD) that are non-working holidays */
  holidays: string[];
};

export const DEFAULT_CALENDAR: CalendarConfig = { workingDays: [1, 2, 3, 4, 5], holidays: [] };

export type EngineTask = {
  id: string;
  duration: number;
  durationType?: DayType;
  dependencies?: (Dependency | string)[];
  constraintStart?: string;
  baselineStart?: string;
  baselineFinish?: string;
};

export type ScheduleInput = {
  tasks: EngineTask[];
  calendar?: Partial<CalendarConfig>;
  /** Project start date (ISO). Tasks with no predecessors start no earlier than this date. */
  projectStart: string;
  /** Optional required finish date. Project finish = later of computed finish and this date. */
  projectFinish?: string;
  /** Simulated slips: taskId -> number of days. */
  slip?: Record<string, number>;
};

export type ScheduledTask = {
  id: string;
  start: string;
  finish: string;
  earlyStart: string;
  earlyFinish: string;
  lateStart: string;
  lateFinish: string;
  duration: number;
  durationType: DayType;
  totalFloat: number;
  freeFloat: number;
  critical: boolean;
  baselineStart?: string;
  baselineFinish?: string;
  startVariance: number;
  finishVariance: number;
  slipDays: number;
};

export type ScheduleResult = {
  tasks: Record<string, ScheduledTask>;
  order: string[];
  projectStart: string;
  projectFinish: string;
  baselineProjectFinish?: string;
  /** Finish variance in working days (positive = later than baseline). */
  finishVarianceDays: number;
  criticalPath: string[];
  errors: string[];
  warnings: string[];
};

export type SlipResult = {
  taskId: string;
  slipDays: number;
  base: ScheduleResult;
  slipped: ScheduleResult;
  oldFinish: string;
  newFinish: string;
  finishMoved: boolean;
  /** Working days the project finish moved (negative would be impossible; 0 = no move). */
  finishShiftDays: number;
  movedTasks: {
    id: string;
    oldStart: string;
    oldFinish: string;
    newStart: string;
    newFinish: string;
    shiftDays: number;
  }[];
};

/* ---------------- Date helpers (UTC day numbers) ---------------- */

const MS_DAY = 86400000;

export function toDay(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y || 1970, (m || 1) - 1, d || 1) / MS_DAY);
}

export function fromDay(day: number): string {
  return new Date(day * MS_DAY).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday. 1970-01-01 was a Thursday. */
export function weekdayOf(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function normalizeCalendar(cal?: Partial<CalendarConfig> | null): CalendarConfig {
  const wd = Array.isArray(cal?.workingDays)
    ? Array.from(new Set(cal!.workingDays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort((a, b) => a - b)
    : [];
  const holidays = Array.isArray(cal?.holidays) ? Array.from(new Set(cal!.holidays.filter((h) => typeof h === "string"))) : [];
  return { workingDays: wd.length ? wd : [...DEFAULT_CALENDAR.workingDays], holidays };
}

function holidaySet(cal: CalendarConfig): Set<number> {
  return new Set(cal.holidays.map(toDay));
}

function isAllowed(day: number, type: DayType, cal: CalendarConfig, holidays: Set<number>): boolean {
  if (type === "calendar") return true;
  return cal.workingDays.includes(weekdayOf(day)) && !holidays.has(day);
}

/** Move `n` allowed days from `day` (forward if n > 0, backward if n < 0). For working
 *  days, a start on a non-working day snaps forward (n=0) or lands on the next working day. */
export function addUnits(day: number, n: number, type: DayType, cal: CalendarConfig, holidays = holidaySet(cal)): number {
  if (type === "calendar") return day + n;
  if (n === 0) {
    let d = day;
    while (!isAllowed(d, "working", cal, holidays)) d++;
    return d;
  }
  const step = n > 0 ? 1 : -1;
  let left = Math.abs(n);
  let d = day;
  while (left > 0) {
    d += step;
    if (isAllowed(d, "working", cal, holidays)) left--;
  }
  return d;
}

/** Snap a day backward to the nearest working day (used by the backward pass). */
export function snapBack(day: number, cal: CalendarConfig, holidays = holidaySet(cal)): number {
  let d = day;
  while (!isAllowed(d, "working", cal, holidays)) d--;
  return d;
}

/** Signed count of allowed days from `from` to `to` (positive when `to` is later). */
export function countUnits(from: number, to: number, type: DayType, cal: CalendarConfig, holidays = holidaySet(cal)): number {
  if (type === "calendar") return to - from;
  if (to > from) {
    let c = 0;
    for (let d = from + 1; d <= to; d++) if (isAllowed(d, "working", cal, holidays)) c++;
    return c;
  }
  if (to < from) {
    let c = 0;
    for (let d = to; d < from; d++) if (isAllowed(d, "working", cal, holidays)) c++;
    return -c;
  }
  return 0;
}

function finishOf(start: number, duration: number, type: DayType, cal: CalendarConfig, holidays: Set<number>): number {
  if (duration <= 0) return start;
  return addUnits(start, duration - 1, type, cal, holidays);
}

function startOf(finish: number, duration: number, type: DayType, cal: CalendarConfig, holidays: Set<number>): number {
  if (duration <= 0) return finish;
  return addUnits(finish, -(duration - 1), type, cal, holidays);
}

/* ---------------- Internal normalized task ---------------- */

type NT = {
  id: string;
  duration: number;
  type: DayType;
  deps: Dependency[];
  constraintStart?: number;
};

function normDeps(deps: (Dependency | string)[] | undefined, id: string, warnings: string[]): Dependency[] {
  const out: Dependency[] = [];
  for (const raw of deps || []) {
    const d: Dependency | null =
      typeof raw === "string" ? { taskId: raw, type: "FS", lag: 0 } : raw && raw.taskId ? { taskId: raw.taskId, type: raw.type || "FS", lag: Number(raw.lag) || 0 } : null;
    if (!d) continue;
    if (d.taskId === id) {
      warnings.push(`Task ${id} depends on itself. The link was ignored.`);
      continue;
    }
    out.push(d);
  }
  return out;
}

function topoOrder(tasks: NT[], warnings: string[], errors: string[]): string[] {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const indeg = new Map<string, number>();
  const succ = new Map<string, string[]>();
  tasks.forEach((t) => indeg.set(t.id, 0));
  for (const t of tasks) {
    for (const d of t.deps) {
      if (!byId.has(d.taskId)) {
        warnings.push(`Task ${t.id} depends on missing task ${d.taskId}. The link was ignored.`);
        continue;
      }
      indeg.set(t.id, (indeg.get(t.id) || 0) + 1);
      const list = succ.get(d.taskId) || [];
      list.push(t.id);
      succ.set(d.taskId, list);
    }
  }
  const queue = tasks.filter((t) => (indeg.get(t.id) || 0) === 0).map((t) => t.id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const s of succ.get(id) || []) {
      const n = (indeg.get(s) || 1) - 1;
      indeg.set(s, n);
      if (n === 0) queue.push(s);
    }
  }
  if (order.length < tasks.length) {
    const inCycle = tasks.filter((t) => !order.includes(t.id)).map((t) => t.id);
    errors.push(`Circular dependency found between tasks: ${inCycle.join(", ")}. Those tasks start at the project start.`);
    // Schedule remaining tasks without dependency links so the plan is still usable.
    for (const id of inCycle) {
      order.push(id);
      for (const t of tasks) if (t.id === id) t.deps = [];
    }
  }
  return order;
}

function forwardPass(
  byId: Map<string, NT>,
  order: string[],
  cal: CalendarConfig,
  holidays: Set<number>,
  projectStart: number,
  extraConstraints: Map<string, number>,
): { es: Map<string, number>; ef: Map<string, number> } {
  const es = new Map<string, number>();
  const ef = new Map<string, number>();
  for (const id of order) {
    const t = byId.get(id)!;
    let earliest = Math.max(projectStart, t.constraintStart ?? projectStart);
    const extra = extraConstraints.get(id);
    if (extra !== undefined) earliest = Math.max(earliest, extra);

    for (const d of t.deps) {
      if (!es.has(d.taskId)) continue;
      const pStart = es.get(d.taskId)!;
      const pFinish = ef.get(d.taskId)!;
      let cand: number;
      switch (d.type) {
        case "SS":
          cand = addUnits(pStart, d.lag, t.type, cal, holidays);
          break;
        case "FF":
          cand = startOf(addUnits(pFinish, d.lag, t.type, cal, holidays), t.duration, t.type, cal, holidays);
          break;
        case "SF":
          cand = startOf(addUnits(pStart, d.lag, t.type, cal, holidays), t.duration, t.type, cal, holidays);
          break;
        case "FS":
        default:
          cand = addUnits(pFinish, 1 + d.lag, t.type, cal, holidays);
          break;
      }
      if (cand > earliest) earliest = cand;
    }
    if (t.type === "working") earliest = addUnits(earliest, 0, "working", cal, holidays);
    es.set(id, earliest);
    ef.set(id, finishOf(earliest, t.duration, t.type, cal, holidays));
  }
  return { es, ef };
}

function backwardPass(
  byId: Map<string, NT>,
  order: string[],
  cal: CalendarConfig,
  holidays: Set<number>,
  es: Map<string, number>,
  ef: Map<string, number>,
  projectFinish: number,
): { ls: Map<string, number>; lf: Map<string, number> } {
  const ls = new Map<string, number>();
  const lf = new Map<string, number>();
  for (const id of order) lf.set(id, projectFinish);
  for (const id of order) {
    const t = byId.get(id)!;
    ls.set(id, startOf(lf.get(id)!, t.duration, t.type, cal, holidays));
  }

  // Precompute successor lists
  const successors = new Map<string, { succId: string; dep: Dependency }[]>();
  for (const s of order) {
    const st = byId.get(s)!;
    for (const dep of st.deps) {
      if (!byId.has(dep.taskId) || !es.has(dep.taskId)) continue;
      const list = successors.get(dep.taskId) || [];
      list.push({ succId: s, dep });
      successors.set(dep.taskId, list);
    }
  }

  for (let i = order.length - 1; i >= 0; i--) {
    const p = byId.get(order[i])!;
    let curLF = lf.get(p.id)!;
    let curLS = ls.get(p.id)!;
    for (const { succId, dep } of successors.get(p.id) || []) {
      const s = byId.get(succId)!;
      const sLS = ls.get(succId)!;
      const sLF = lf.get(succId)!;
      if (dep.type === "FS") {
        let limit = addUnits(sLS, -(1 + dep.lag), s.type, cal, holidays);
        if (p.type === "working") limit = snapBack(limit, cal, holidays);
        if (limit < curLF) {
          curLF = limit;
          curLS = startOf(curLF, p.duration, p.type, cal, holidays);
        }
      } else if (dep.type === "SS") {
        let limit = addUnits(sLS, -dep.lag, s.type, cal, holidays);
        if (p.type === "working") limit = snapBack(limit, cal, holidays);
        if (limit < curLS) {
          curLS = limit;
          curLF = finishOf(curLS, p.duration, p.type, cal, holidays);
        }
      } else if (dep.type === "FF") {
        let limit = addUnits(sLF, -dep.lag, s.type, cal, holidays);
        if (p.type === "working") limit = snapBack(limit, cal, holidays);
        if (limit < curLF) {
          curLF = limit;
          curLS = startOf(curLF, p.duration, p.type, cal, holidays);
        }
      } else if (dep.type === "SF") {
        let limit = addUnits(sLF, -dep.lag, s.type, cal, holidays);
        if (p.type === "working") limit = snapBack(limit, cal, holidays);
        if (limit < curLS) {
          curLS = limit;
          curLF = finishOf(curLS, p.duration, p.type, cal, holidays);
        }
      }
    }
    lf.set(p.id, curLF);
    ls.set(p.id, curLS);
  }
  return { ls, lf };
}

function buildResult(
  input: ScheduleInput,
  byId: Map<string, NT>,
  order: string[],
  cal: CalendarConfig,
  holidays: Set<number>,
  projectStartDay: number,
  es: Map<string, number>,
  ef: Map<string, number>,
  ls: Map<string, number>,
  lf: Map<string, number>,
  projectFinishDay: number,
  slip: Record<string, number>,
  errors: string[],
  warnings: string[],
): ScheduleResult {
  const tasks: Record<string, ScheduledTask> = {};
  const rawById = new Map(input.tasks.map((t) => [t.id, t]));

  // Successor links for free float
  const successors = new Map<string, { succId: string; dep: Dependency }[]>();
  for (const id of order) {
    const t = byId.get(id)!;
    for (const dep of t.deps) {
      if (!byId.has(dep.taskId) || !es.has(dep.taskId)) continue;
      const list = successors.get(dep.taskId) || [];
      list.push({ succId: id, dep });
      successors.set(dep.taskId, list);
    }
  }

  let baselineProjectFinishDay: number | undefined;
  for (const id of order) {
    const t = byId.get(id)!;
    const raw = rawById.get(id)!;
    const totalFloat = countUnits(es.get(id)!, ls.get(id)!, t.type, cal, holidays);

    let freeFloat: number;
    const succs = successors.get(id) || [];
    if (!succs.length) {
      freeFloat = countUnits(ef.get(id)!, projectFinishDay, t.type, cal, holidays);
    } else {
      freeFloat = Number.POSITIVE_INFINITY;
      for (const { succId, dep } of succs) {
        const s = byId.get(succId)!;
        let slack: number;
        if (dep.type === "FS") {
          let limit = addUnits(es.get(succId)!, -(1 + dep.lag), s.type, cal, holidays);
          if (t.type === "working") limit = snapBack(limit, cal, holidays);
          slack = countUnits(ef.get(id)!, limit, t.type, cal, holidays);
        } else if (dep.type === "SS") {
          let limit = addUnits(es.get(succId)!, -dep.lag, s.type, cal, holidays);
          if (t.type === "working") limit = snapBack(limit, cal, holidays);
          slack = countUnits(es.get(id)!, limit, t.type, cal, holidays);
        } else if (dep.type === "FF") {
          let limit = addUnits(ef.get(succId)!, -dep.lag, s.type, cal, holidays);
          if (t.type === "working") limit = snapBack(limit, cal, holidays);
          slack = countUnits(ef.get(id)!, limit, t.type, cal, holidays);
        } else {
          let limit = addUnits(ef.get(succId)!, -dep.lag, s.type, cal, holidays);
          if (t.type === "working") limit = snapBack(limit, cal, holidays);
          slack = countUnits(es.get(id)!, limit, t.type, cal, holidays);
        }
        if (slack < freeFloat) freeFloat = slack;
      }
      if (!Number.isFinite(freeFloat)) freeFloat = totalFloat;
    }
    freeFloat = Math.max(0, freeFloat);

    let startVariance = 0;
    let finishVariance = 0;
    if (raw.baselineStart) startVariance = countUnits(toDay(raw.baselineStart), es.get(id)!, t.type, cal, holidays);
    if (raw.baselineFinish) finishVariance = countUnits(toDay(raw.baselineFinish), ef.get(id)!, t.type, cal, holidays);
    if (raw.baselineFinish) {
      const bf = toDay(raw.baselineFinish);
      baselineProjectFinishDay = baselineProjectFinishDay === undefined ? bf : Math.max(baselineProjectFinishDay, bf);
    }

    tasks[id] = {
      id,
      start: fromDay(es.get(id)!),
      finish: fromDay(ef.get(id)!),
      earlyStart: fromDay(es.get(id)!),
      earlyFinish: fromDay(ef.get(id)!),
      lateStart: fromDay(ls.get(id)!),
      lateFinish: fromDay(lf.get(id)!),
      duration: t.duration,
      durationType: t.type,
      totalFloat,
      freeFloat,
      critical: totalFloat <= 0,
      baselineStart: raw.baselineStart,
      baselineFinish: raw.baselineFinish,
      startVariance,
      finishVariance,
      slipDays: slip[id] || 0,
    };
  }

  const criticalPath = order.filter((id) => tasks[id].critical).sort((a, b) => {
    const d = es.get(a)! - es.get(b)!;
    return d !== 0 ? d : a.localeCompare(b);
  });

  let finishVarianceDays = 0;
  if (baselineProjectFinishDay !== undefined) finishVarianceDays = countUnits(baselineProjectFinishDay, projectFinishDay, "working", cal, holidays);

  return {
    tasks,
    order,
    projectStart: fromDay(projectStartDay),
    projectFinish: fromDay(projectFinishDay),
    baselineProjectFinish: baselineProjectFinishDay !== undefined ? fromDay(baselineProjectFinishDay) : undefined,
    finishVarianceDays,
    criticalPath,
    errors,
    warnings,
  };
}

/* ---------------- Public API ---------------- */

export function computeSchedule(input: ScheduleInput): ScheduleResult {
  const cal = normalizeCalendar(input.calendar);
  const holidays = holidaySet(cal);
  const errors: string[] = [];
  const warnings: string[] = [];
  const slip = input.slip || {};

  const tasks: NT[] = input.tasks.map((t) => ({
    id: t.id,
    duration: Math.max(0, Math.round(Number(t.duration) || 0)),
    type: t.durationType === "calendar" ? "calendar" : "working",
    deps: normDeps(t.dependencies, t.id, warnings),
    constraintStart: t.constraintStart ? toDay(t.constraintStart) : undefined,
  }));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const order = topoOrder(tasks, warnings, errors);
  const projectStartDay = addUnits(toDay(input.projectStart), 0, "working", cal, holidays);

  // Pass 1: normal schedule
  const pass1 = forwardPass(byId, order, cal, holidays, projectStartDay, new Map());

  // Optional slip constraints (push task earliest starts by N days)
  const extra = new Map<string, number>();
  for (const [taskId, days] of Object.entries(slip)) {
    const t = byId.get(taskId);
    if (!t || !days) continue;
    const base = pass1.es.get(taskId)!;
    extra.set(taskId, addUnits(base, Math.round(days), t.type, cal, holidays));
  }

  const { es, ef } = extra.size ? forwardPass(byId, order, cal, holidays, projectStartDay, extra) : pass1;

  let projectFinishDay = projectStartDay;
  for (const id of order) projectFinishDay = Math.max(projectFinishDay, ef.get(id)!);
  if (input.projectFinish) projectFinishDay = Math.max(projectFinishDay, toDay(input.projectFinish));

  const { ls, lf } = backwardPass(byId, order, cal, holidays, es, ef, projectFinishDay);

  return buildResult(input, byId, order, cal, holidays, projectStartDay, es, ef, ls, lf, projectFinishDay, slip, errors, warnings);
}

/** Simulate a slip of N days on one task and compare with the current schedule. */
export function simulateSlip(input: ScheduleInput, taskId: string, slipDays: number): SlipResult {
  const base = computeSchedule(input);
  if (!input.tasks.some((t) => t.id === taskId)) throw new Error(`Unknown task: ${taskId}`);
  const slipped = computeSchedule({ ...input, slip: { ...(input.slip || {}), [taskId]: slipDays } });
  const movedTasks: SlipResult["movedTasks"] = [];
  for (const id of base.order) {
    const a = base.tasks[id];
    const b = slipped.tasks[id];
    if (a.start !== b.start || a.finish !== b.finish) {
      movedTasks.push({
        id,
        oldStart: a.start,
        oldFinish: a.finish,
        newStart: b.start,
        newFinish: b.finish,
        shiftDays: countUnits(toDay(a.start), toDay(b.start), a.durationType, normalizeCalendar(input.calendar)),
      });
    }
  }
  const cal = normalizeCalendar(input.calendar);
  const shift = countUnits(toDay(base.projectFinish), toDay(slipped.projectFinish), "working", cal);
  return {
    taskId,
    slipDays,
    base,
    slipped,
    oldFinish: base.projectFinish,
    newFinish: slipped.projectFinish,
    finishMoved: slipped.projectFinish !== base.projectFinish,
    finishShiftDays: shift,
    movedTasks,
  };
}
