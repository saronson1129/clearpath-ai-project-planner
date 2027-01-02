/**
 * Microsoft Project (MSPDI) standard model.
 *
 * The model follows Microsoft Project's standard fields: hierarchical WBS and outline
 * levels (phase summary tasks with subtasks), duration in working days, Start/Finish,
 * predecessors with FS/SS/FF/SF links and lag, constraints, milestones, resources,
 * assignments, cost, % complete, baselines and notes.
 *
 * Dates come from the ClearPath scheduling engine. The XML assumes an 8-hour working day
 * (08:00-12:00 and 13:00-17:00) and uses the workspace calendar (default Monday-Friday,
 * 480 minutes per day, 2400 minutes per week, 20 days per month). Holiday dates become
 * non-working calendar exceptions. These assumptions are written into the project XML
 * (MinutesPerDay, MinutesPerWeek, DaysPerMonth, calendar week days).
 */
import { workspaceSchedule } from "./schedule";
import type { ProjectCalendar, Task, Workspace } from "./types";
import type { ScheduleResult } from "./engine";

const MINUTES_PER_DAY = 480;
const TENTHS_PER_DAY = MINUTES_PER_DAY * 10; // 4800

const MSP_LINK_TYPE: Record<string, number> = { FF: 0, FS: 1, SF: 2, SS: 3 };
const CONSTRAINT_ASAP = 0;
const CONSTRAINT_SNET = 4; // Start No Earlier Than

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  CAD: "$",
  AUD: "$",
  MXN: "$",
  BRL: "R$",
};

export type MsProjectPredecessor = {
  predecessorUid: number;
  /** FS, SS, FF or SF. */
  type: "FS" | "SS" | "FF" | "SF";
  /** Lag in working days. */
  lag: number;
};

export type MsProjectBaseline = {
  start: string;
  finish: string;
  duration: number;
};

export type MsProjectTask = {
  uid: number;
  id: number;
  name: string;
  type: 1; // fixed duration
  isNull: 0;
  wbs: string;
  outlineNumber: string;
  outlineLevel: number;
  start: string;
  finish: string;
  /** Duration in working days. */
  duration: number;
  durationFormat: 7; // days
  work: string; // ISO 8601 duration
  milestone: boolean;
  summary: boolean;
  critical: boolean;
  earlyStart: string;
  earlyFinish: string;
  lateStart: string;
  lateFinish: string;
  freeSlack: number; // working days
  totalSlack: number; // working days
  fixedCost: number;
  fixedCostAccrual: 3; // prorated
  percentComplete: number;
  cost: number;
  remainingCost: number;
  constraintType: number;
  constraintDate?: string;
  notes: string;
  predecessors: MsProjectPredecessor[];
  baseline?: MsProjectBaseline;
  assignee?: string;
  /** Original ClearPath task WBS, for traceability in notes. */
  appWbs?: string;
};

export type MsProjectResource = {
  uid: number;
  id: number;
  name: string;
  initials: string;
  type: 1; // work resource
  isNull: 0;
  maxUnits: number;
  standardRate: number;
  overtimeRate: number;
  costPerUse: number;
};

export type MsProjectAssignment = {
  uid: number;
  taskUid: number;
  resourceUid: number;
  percentWorkComplete: number;
  cost: number;
  start: string;
  finish: string;
  units: number;
  work: string; // ISO 8601 duration
};

export type MsProjectCalendar = {
  uid: number;
  name: string;
  isBaseCalendar: boolean;
  workingDays: number[];
  holidays: string[];
};

export type MsProjectModel = {
  project: {
    name: string;
    title: string;
    subject: string;
    author: string;
    created: string;
    start: string;
    finish: string;
    currency: string;
    currencySymbol: string;
    calendarUid: number;
    minutesPerDay: number;
    minutesPerWeek: number;
    daysPerMonth: number;
  };
  calendar: MsProjectCalendar;
  tasks: MsProjectTask[];
  resources: MsProjectResource[];
  assignments: MsProjectAssignment[];
};

const MS_DAY = 86400000;

function isWorkingDay(iso: string, cal: ProjectCalendar): boolean {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t)) return false;
  const wd = new Date(t).getUTCDay();
  return cal.workingDays.includes(wd) && !cal.holidays.includes(iso);
}

/** Count of working days from start to finish, inclusive. */
export function workingDaysInclusive(start: string, finish: string, cal: ProjectCalendar): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${finish}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  let count = 0;
  for (let t = a; t <= b; t += MS_DAY) {
    if (isWorkingDay(new Date(t).toISOString().slice(0, 10), cal)) count++;
  }
  return count;
}

/** ISO 8601 duration for working days, using an 8-hour day. 1 day -> PT8H0M0S. */
export function mspDurationIso(days: number): string {
  const minutes = Math.max(0, Math.round(days * MINUTES_PER_DAY));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `PT${h}H${m}M0S`;
}

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function startStamp(date: string, milestone = false): string {
  return `${date}T${milestone ? "17:00:00" : "08:00:00"}`;
}

function finishStamp(date: string): string {
  return `${date}T17:00:00`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return parts
    .slice(0, 3)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

/** Planned task cost from the workspace budget lines that the planner created for the task. */
function taskCost(ws: Workspace, t: Task): number {
  let sum = 0;
  let found = false;
  for (const b of ws.budget) {
    if (b.category === t.phase && typeof b.description === "string" && b.description.startsWith(`${t.name} (`)) {
      sum += Number(b.planned) || 0;
      found = true;
    }
  }
  return found ? round2(sum) : 0;
}

type LeafSpec = {
  key: string;
  phase: string;
  name: string;
  appWbs?: string;
  start: string;
  finish: string;
  duration: number;
  milestone: boolean;
  critical: boolean;
  earlyStart: string;
  earlyFinish: string;
  lateStart: string;
  lateFinish: string;
  freeSlack: number;
  totalSlack: number;
  progress: number;
  cost: number;
  notes: string;
  constraintStart?: string;
  baselineStart?: string;
  baselineFinish?: string;
  assignee?: string;
  predecessors: { key: string; type: "FS" | "SS" | "FF" | "SF"; lag: number }[];
};

function labelsOr(labels: Record<string, string>, key: string, fallback: string): string {
  return labels[key] || fallback;
}

function buildLeafSpecs(ws: Workspace, sched: ScheduleResult, cal: ProjectCalendar, labels: Record<string, string>): { phaseOrder: string[]; byPhase: Map<string, LeafSpec[]>; milestonePhase: string } {
  const phaseOrder: string[] = [];
  const byPhase = new Map<string, LeafSpec[]>();
  const ensurePhase = (phase: string) => {
    if (!byPhase.has(phase)) {
      byPhase.set(phase, []);
      phaseOrder.push(phase);
    }
  };

  const taskPhase = new Map<string, string>();
  for (const t of ws.tasks) {
    const phase = t.phase || "General";
    taskPhase.set(t.id, phase);
    ensurePhase(phase);
    const s = sched.tasks[t.id];
    const start = s?.start || t.start || ws.startDate;
    const finish = s?.finish || t.finish || start;
    const milestone = Boolean(t.milestone) || t.duration === 0;
    // MS Project durations are working time. Calendar-day tasks are converted using the calendar.
    const duration = milestone ? 0 : t.durationType === "calendar" ? Math.max(1, workingDaysInclusive(start, finish, cal)) : t.duration;
    const cost = taskCost(ws, t);
    const progress = Math.max(0, Math.min(100, Math.round(Number(t.progress) || 0)));
    const noteParts = [
      `${labelsOr(labels, "Phase", "Phase")}: ${phase}`,
      t.wbs ? `${labelsOr(labels, "WBS", "WBS")}: ${t.wbs}` : "",
      t.notes || "",
      t.deliverable ? `${labelsOr(labels, "Deliverable", "Deliverable")}: ${t.deliverable}` : "",
      t.durationType === "calendar" ? "ClearPath duration type: calendar days (converted to working days for MS Project)." : "",
    ].filter(Boolean);
    byPhase.get(phase)!.push({
      key: t.id,
      phase,
      name: t.name,
      appWbs: t.wbs,
      start,
      finish,
      duration,
      milestone,
      critical: Boolean(s?.critical),
      earlyStart: s?.earlyStart || start,
      earlyFinish: s?.earlyFinish || finish,
      lateStart: s?.lateStart || start,
      lateFinish: s?.lateFinish || finish,
      freeSlack: Math.max(0, s?.freeFloat ?? 0),
      totalSlack: Math.max(0, s?.totalFloat ?? 0),
      progress,
      cost,
      notes: noteParts.join("\n"),
      constraintStart: t.constraintStart,
      baselineStart: t.baselineStart,
      baselineFinish: t.baselineFinish,
      assignee: t.assignee || undefined,
      predecessors: t.dependencies
        .filter((d) => d.taskId && d.taskId !== t.id && ws.tasks.some((x) => x.id === d.taskId))
        .map((d) => ({ key: d.taskId, type: d.type || "FS", lag: Math.round(Number(d.lag) || 0) })),
    });
  }

  // Milestones become zero-duration MS Project tasks. Linked milestones sit in the same phase
  // as their task and keep a finish-to-start link to it. Unlinked milestones go in their own group.
  const milestonePhase = labelsOr(labels, "Milestones", "Milestones");
  for (const m of ws.milestones) {
    const linkedId = m.taskId && taskPhase.has(m.taskId) ? m.taskId : undefined;
    const phase = linkedId ? taskPhase.get(linkedId)! : milestonePhase;
    ensurePhase(phase);
    const linked = linkedId ? byPhase.get(phase)!.find((x) => x.key === linkedId) : undefined;
    const date = m.date || linked?.finish || ws.startDate;
    const status = m.status === "done" ? "100%" : m.status === "at_risk" ? labelsOr(labels, "At risk", "At risk") : labelsOr(labels, "Planned", "Planned");
    byPhase.get(phase)!.push({
      key: `milestone:${m.id}`,
      phase,
      name: m.name,
      start: date,
      finish: date,
      duration: 0,
      milestone: true,
      critical: Boolean(linked?.critical),
      earlyStart: date,
      earlyFinish: date,
      lateStart: linked?.lateStart || date,
      lateFinish: linked?.lateFinish || date,
      freeSlack: 0,
      totalSlack: linked?.totalSlack ?? 0,
      progress: m.status === "done" ? 100 : 0,
      cost: 0,
      notes: `${labelsOr(labels, "Milestone", "Milestone")}: ${m.name}\n${labelsOr(labels, "Status", "Status")}: ${status}`,
      predecessors: linkedId ? [{ key: linkedId, type: "FS" as const, lag: 0 }] : [],
      assignee: undefined,
    });
  }

  // Keep tasks first in each phase, then milestones, preserving original order.
  for (const phase of phaseOrder) {
    const list = byPhase.get(phase)!;
    list.sort((a, b) => Number(a.milestone) - Number(b.milestone));
  }
  return { phaseOrder, byPhase, milestonePhase };
}

function summaryFields(children: { start: string; finish: string; duration: number; progress: number; cost: number; critical: boolean; totalSlack: number; baselineStart?: string; baselineFinish?: string }[], cal: ProjectCalendar) {
  const start = children.reduce((min, c) => (c.start < min ? c.start : min), children[0].start);
  const finish = children.reduce((max, c) => (c.finish > max ? c.finish : max), children[0].finish);
  const allMilestones = children.every((c) => c.duration === 0);
  const duration = allMilestones ? 0 : Math.max(1, workingDaysInclusive(start, finish, cal));
  const totalDur = children.reduce((s, c) => s + c.duration, 0);
  const progress = totalDur > 0 ? Math.round(children.reduce((s, c) => s + c.progress * c.duration, 0) / totalDur) : Math.round(children.reduce((s, c) => s + c.progress, 0) / children.length);
  const cost = round2(children.reduce((s, c) => s + c.cost, 0));
  const critical = children.some((c) => c.critical);
  const totalSlack = children.reduce((min, c) => (c.totalSlack < min ? c.totalSlack : min), children[0].totalSlack);
  const baselines = children.filter((c) => c.baselineStart && c.baselineFinish);
  const baseline =
    baselines.length > 0
      ? {
          start: baselines.reduce((min, c) => (c.baselineStart! < min ? c.baselineStart! : min), baselines[0].baselineStart!),
          finish: baselines.reduce((max, c) => (c.baselineFinish! > max ? c.baselineFinish! : max), baselines[0].baselineFinish!),
        }
      : undefined;
  return { start, finish, duration, progress, cost, critical, totalSlack, baseline };
}

/** Build the Microsoft Project model for a workspace. Dates come from the scheduling engine. */
export function buildMsProjectModel(ws: Workspace, sched: ScheduleResult = workspaceSchedule(ws), labels: Record<string, string> = {}): MsProjectModel {
  const cal: ProjectCalendar = ws.calendar || { workingDays: [1, 2, 3, 4, 5], holidays: [] };
  const { phaseOrder, byPhase, milestonePhase } = buildLeafSpecs(ws, sched, cal, labels);
  if (byPhase.has(milestonePhase) && byPhase.get(milestonePhase)!.every((x) => x.milestone)) {
    // Keep the milestone-only summary at the end, after the work phases.
    const idx = phaseOrder.indexOf(milestonePhase);
    if (idx >= 0 && idx !== phaseOrder.length - 1) {
      phaseOrder.splice(idx, 1);
      phaseOrder.push(milestonePhase);
    }
  }

  // Assign UIDs: project summary 0, then each phase summary and its subtasks.
  const uidOfLeaf = new Map<string, number>();
  type GroupPlan = { phase: string; summaryUid: number; leaves: { leaf: LeafSpec; uid: number }[] };
  const plans: GroupPlan[] = [];
  let nextUid = 1;
  for (const phase of phaseOrder) {
    const leaves = byPhase.get(phase)!;
    if (!leaves.length) continue;
    const summaryUid = nextUid++;
    const leafPlans = leaves.map((leaf) => {
      const uid = nextUid++;
      uidOfLeaf.set(leaf.key, uid);
      return { leaf, uid };
    });
    plans.push({ phase, summaryUid, leaves: leafPlans });
  }

  const tasks: MsProjectTask[] = [];
  const pushLeaf = (leaf: LeafSpec, uid: number, wbs: string) => {
    const predecessors: MsProjectPredecessor[] = leaf.predecessors
      .map((p) => ({ predecessorUid: uidOfLeaf.get(p.key) || 0, type: p.type, lag: p.lag }))
      .filter((p) => p.predecessorUid > 0 && p.predecessorUid !== uid);
    const baseline = leaf.baselineStart && leaf.baselineFinish ? { start: leaf.baselineStart, finish: leaf.baselineFinish, duration: workingDaysInclusive(leaf.baselineStart, leaf.baselineFinish, cal) } : undefined;
    const msp: MsProjectTask = {
      uid,
      id: tasks.length,
      name: leaf.name,
      type: 1,
      isNull: 0,
      wbs,
      outlineNumber: wbs,
      outlineLevel: 2,
      start: leaf.start,
      finish: leaf.finish,
      duration: leaf.milestone ? 0 : leaf.duration,
      durationFormat: 7,
      work: mspDurationIso(leaf.milestone ? 0 : leaf.duration),
      milestone: leaf.milestone,
      summary: false,
      critical: leaf.critical,
      earlyStart: leaf.earlyStart,
      earlyFinish: leaf.earlyFinish,
      lateStart: leaf.lateStart,
      lateFinish: leaf.lateFinish,
      freeSlack: leaf.milestone ? 0 : leaf.freeSlack,
      totalSlack: leaf.totalSlack,
      fixedCost: leaf.milestone ? 0 : leaf.cost,
      fixedCostAccrual: 3,
      percentComplete: leaf.progress,
      cost: leaf.milestone ? 0 : leaf.cost,
      remainingCost: round2((leaf.milestone ? 0 : leaf.cost) * (100 - leaf.progress) / 100),
      constraintType: leaf.constraintStart ? CONSTRAINT_SNET : CONSTRAINT_ASAP,
      constraintDate: leaf.constraintStart ? startStamp(leaf.constraintStart) : undefined,
      notes: leaf.notes,
      predecessors,
      baseline,
      assignee: leaf.assignee,
      appWbs: leaf.appWbs,
    };
    tasks.push(msp);
    return msp;
  };

  // Root project summary task (UID 0).
  const projectStart = sched.projectStart;
  const projectFinish = sched.projectFinish;
  const rootDur = Math.max(1, workingDaysInclusive(projectStart, projectFinish, cal));
  const allLeafCost = round2(Array.from(uidOfLeaf.keys()).length ? plans.flatMap((p) => p.leaves).reduce((s, l) => s + (l.leaf.milestone ? 0 : l.leaf.cost), 0) : 0);
  const allLeafDur = plans.flatMap((p) => p.leaves).filter((l) => !l.leaf.milestone).reduce((s, l) => s + l.leaf.duration, 0);
  const projectProgress = allLeafDur > 0 ? Math.round(plans.flatMap((p) => p.leaves).filter((l) => !l.leaf.milestone).reduce((s, l) => s + l.leaf.progress * l.leaf.duration, 0) / allLeafDur) : 0;
  const rootBaselines = plans.flatMap((p) => p.leaves).filter((l) => l.leaf.baselineStart && l.leaf.baselineFinish);
  const anyCritical = plans.some((p) => p.leaves.some((l) => l.leaf.critical));
  tasks.push({
    uid: 0,
    id: 0,
    name: ws.name,
    type: 1,
    isNull: 0,
    wbs: "0",
    outlineNumber: "0",
    outlineLevel: 0,
    start: projectStart,
    finish: projectFinish,
    duration: rootDur,
    durationFormat: 7,
    work: mspDurationIso(rootDur),
    milestone: false,
    summary: true,
    critical: anyCritical,
    earlyStart: projectStart,
    earlyFinish: projectFinish,
    lateStart: projectStart,
    lateFinish: projectFinish,
    freeSlack: 0,
    totalSlack: 0,
    fixedCost: allLeafCost,
    fixedCostAccrual: 3,
    percentComplete: projectProgress,
    cost: allLeafCost,
    remainingCost: round2(allLeafCost * (100 - projectProgress) / 100),
    constraintType: CONSTRAINT_ASAP,
    notes: ws.scope || ws.brief || "",
    predecessors: [],
    baseline:
      rootBaselines.length > 0
        ? {
            start: rootBaselines.reduce((min, l) => (l.leaf.baselineStart! < min ? l.leaf.baselineStart! : min), rootBaselines[0].leaf.baselineStart!),
            finish: rootBaselines.reduce((max, l) => (l.leaf.baselineFinish! > max ? l.leaf.baselineFinish! : max), rootBaselines[0].leaf.baselineFinish!),
            duration: rootDur,
          }
        : undefined,
  });

  plans.forEach((plan, gi) => {
    const phaseIndex = gi + 1;
    const summaryUid = plan.summaryUid;
    const leafRows = plan.leaves.map((lp, ci) => pushLeaf(lp.leaf, lp.uid, `${phaseIndex}.${ci + 1}`));
    const children = plan.leaves.map((lp) => ({
      start: lp.leaf.start,
      finish: lp.leaf.finish,
      duration: lp.leaf.milestone ? 0 : lp.leaf.duration,
      progress: lp.leaf.progress,
      cost: lp.leaf.milestone ? 0 : lp.leaf.cost,
      critical: lp.leaf.critical,
      totalSlack: lp.leaf.totalSlack,
      baselineStart: lp.leaf.baselineStart,
      baselineFinish: lp.leaf.baselineFinish,
    }));
    const s = summaryFields(children, cal);
    const wbs = `${phaseIndex}`;
    const summaryTask: MsProjectTask = {
      uid: summaryUid,
      id: summaryUid,
      name: plan.phase,
      type: 1,
      isNull: 0,
      wbs,
      outlineNumber: wbs,
      outlineLevel: 1,
      start: s.start,
      finish: s.finish,
      duration: s.duration,
      durationFormat: 7,
      work: mspDurationIso(s.duration),
      milestone: false,
      summary: true,
      critical: s.critical,
      earlyStart: s.start,
      earlyFinish: s.finish,
      lateStart: s.start,
      lateFinish: s.finish,
      freeSlack: 0,
      totalSlack: s.totalSlack,
      fixedCost: s.cost,
      fixedCostAccrual: 3,
      percentComplete: s.progress,
      cost: s.cost,
      remainingCost: round2(s.cost * (100 - s.progress) / 100),
      constraintType: CONSTRAINT_ASAP,
      notes: `${labelsOr(labels, "Phase", "Phase")}: ${plan.phase}`,
      predecessors: [],
      baseline: s.baseline ? { start: s.baseline.start, finish: s.baseline.finish, duration: workingDaysInclusive(s.baseline.start, s.baseline.finish, cal) } : undefined,
    };
    // Insert the summary before its subtasks (they were pushed just above).
    tasks.splice(tasks.length - leafRows.length, 0, summaryTask);
  });

  // Re-number IDs to match row order, and map old UIDs to final IDs for assignments.
  tasks.forEach((t, i) => {
    t.id = i;
  });

  // Resources from task assignees (and task owners typed in by hand).
  const resources: MsProjectResource[] = [];
  const resourceUid = new Map<string, number>();
  for (const t of tasks) {
    if (t.summary) continue;
    const name = (t.assignee || "").trim();
    if (!name || resourceUid.has(name)) continue;
    const uid = resources.length + 1;
    resourceUid.set(name, uid);
    resources.push({
      uid,
      id: uid,
      name,
      initials: initialsOf(name),
      type: 1,
      isNull: 0,
      maxUnits: 1,
      standardRate: 0,
      overtimeRate: 0,
      costPerUse: 0,
    });
  }

  const assignments: MsProjectAssignment[] = [];
  for (const t of tasks) {
    if (t.summary) continue;
    const name = (t.assignee || "").trim();
    const ruid = name ? resourceUid.get(name) : undefined;
    if (!ruid) continue;
    assignments.push({
      uid: assignments.length + 1,
      taskUid: t.uid,
      resourceUid: ruid,
      percentWorkComplete: t.percentComplete,
      cost: t.cost,
      start: t.start,
      finish: t.finish,
      units: 1,
      work: t.work,
    });
  }

  const currency = (ws.currency || "USD").toUpperCase();
  return {
    project: {
      name: ws.name,
      title: ws.name,
      subject: (ws.brief || "").slice(0, 250),
      author: "ClearPath Project & Benefits Solutions",
      created: new Date().toISOString().slice(0, 19),
      start: projectStart,
      finish: projectFinish,
      currency,
      currencySymbol: CURRENCY_SYMBOLS[currency] || currency,
      calendarUid: 1,
      minutesPerDay: MINUTES_PER_DAY,
      minutesPerWeek: MINUTES_PER_DAY * Math.max(1, cal.workingDays.length),
      daysPerMonth: 20,
    },
    calendar: {
      uid: 1,
      name: "Standard",
      isBaseCalendar: true,
      workingDays: [...cal.workingDays],
      holidays: [...cal.holidays],
    },
    tasks,
    resources,
    assignments,
  };
}
