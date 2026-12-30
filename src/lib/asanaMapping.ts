/**
 * Pure mapping from a ClearPath plan to an Asana project draft.
 *
 * No network, database or environment access here. The export code turns the
 * draft into a real Asana project with sections and tasks.
 */
import type { Task, Workspace } from "./types";

/** Text used in section names, task notes and priority labels. Override for other languages. */
export type AsanaLabelSet = {
  owner: string;
  duration: string;
  days: string;
  start: string;
  finish: string;
  deliverable: string;
  priority: string;
  notes: string;
  todo: string;
  inProgress: string;
  done: string;
  general: string;
  low: string;
  medium: string;
  high: string;
  critical: string;
  subtasks: string;
};

export const DEFAULT_ASANA_LABELS: AsanaLabelSet = {
  owner: "Owner",
  duration: "Duration",
  days: "days",
  start: "Start",
  finish: "Finish",
  deliverable: "Deliverable",
  priority: "Priority",
  notes: "Notes",
  todo: "To Do",
  inProgress: "In Progress",
  done: "Done",
  general: "General",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
  subtasks: "Subtasks",
};

export type AsanaTaskDraft = {
  name: string;
  /** Task notes: owner, duration, dates, deliverable, priority, notes and a subtask checklist. */
  notes: string;
  /** Plain day (YYYY-MM-DD) from the task finish date. Sent as due_on. */
  dueOn?: string;
  /** Name of the section this task goes in. */
  section: string;
  taskId: string;
  wbs: string;
};

export type AsanaProjectDraft = {
  name: string;
  /** Section names in creation order. */
  sections: string[];
  /** Tasks in task order. Each task names its section. */
  tasks: AsanaTaskDraft[];
};

type RawTask = Task & { priority?: unknown; subtasks?: unknown };

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function taskSubtasks(task: Task): { name: string; complete: boolean }[] {
  const raw = (task as RawTask).subtasks;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const items: { name: string; complete: boolean }[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") {
      const name = entry.trim();
      if (name) items.push({ name, complete: false });
    } else if (entry && typeof entry === "object") {
      const obj = entry as { name?: unknown; title?: unknown; complete?: unknown; done?: unknown };
      const name = clean(obj.name) || clean(obj.title);
      if (name) items.push({ name, complete: Boolean(obj.complete ?? obj.done) });
    }
  }
  return items;
}

/** Priority word for a task, or undefined when the task has no priority. */
export function asanaPriorityLabel(task: Task, labels: AsanaLabelSet = DEFAULT_ASANA_LABELS): string | undefined {
  const priority = (task as RawTask).priority;
  if (priority === "low") return labels.low;
  if (priority === "medium") return labels.medium;
  if (priority === "high") return labels.high;
  if (priority === "critical") return labels.critical;
  return undefined;
}

/** Due day (YYYY-MM-DD) from the task finish date, or undefined when the task has no finish date. */
export function asanaDueOn(task: Task): string | undefined {
  const finish = clean(task.finish);
  if (!finish) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(finish);
  return match ? match[1] : undefined;
}

/** Task notes with owner, duration, dates, deliverable, priority, notes and a subtask checklist. */
export function asanaTaskNotes(task: Task, labels: AsanaLabelSet = DEFAULT_ASANA_LABELS): string {
  const lines: string[] = [];
  const owner = clean(task.assignee);
  if (owner) lines.push(`${labels.owner}: ${owner}`);
  const duration = Math.max(0, Math.round(Number(task.duration) || 0));
  lines.push(`${labels.duration}: ${duration} ${labels.days}`);
  const start = clean(task.start);
  if (start) lines.push(`${labels.start}: ${start}`);
  const finish = clean(task.finish);
  if (finish) lines.push(`${labels.finish}: ${finish}`);
  const deliverable = clean(task.deliverable);
  if (deliverable) lines.push(`${labels.deliverable}: ${deliverable}`);
  const priority = asanaPriorityLabel(task, labels);
  if (priority) lines.push(`${labels.priority}: ${priority}`);
  const notes = clean(task.notes);
  if (notes) lines.push(`${labels.notes}: ${notes}`);
  const subtasks = taskSubtasks(task);
  if (subtasks.length) {
    lines.push("");
    lines.push(`${labels.subtasks}:`);
    for (const item of subtasks) lines.push(`- [${item.complete ? "x" : " "}] ${item.name}`);
  }
  return lines.join("\n");
}

/**
 * Build the Asana project draft for a plan.
 * - Sections follow the plan phases in the order they first appear.
 * - Tasks with no phase go to a General section when other tasks have phases.
 * - If no task has a phase, use To Do, In Progress and Done (by progress).
 * - Tasks keep the plan task order. Each task has a name, notes, due day when set and its section.
 */
export function buildAsanaProject(
  ws: Pick<Workspace, "name" | "tasks"> & Partial<Pick<Workspace, "client" | "brief">>,
  labels: AsanaLabelSet = DEFAULT_ASANA_LABELS,
): AsanaProjectDraft {
  const tasks = Array.isArray(ws.tasks) ? ws.tasks : [];
  const phases: string[] = [];
  for (const task of tasks) {
    const phase = clean(task.phase);
    if (phase && !phases.includes(phase)) phases.push(phase);
  }

  const hasPhases = phases.length > 0;
  let sectionNames: string[];
  let sectionFor: (task: Task) => string;

  if (hasPhases) {
    const tasksWithoutPhase = tasks.some((task) => !clean(task.phase));
    sectionNames = tasksWithoutPhase ? [...phases, labels.general] : [...phases];
    sectionFor = (task) => clean(task.phase) || labels.general;
  } else {
    sectionNames = [labels.todo, labels.inProgress, labels.done];
    sectionFor = (task) => {
      const progress = Number(task.progress) || 0;
      if (progress >= 100) return labels.done;
      if (progress > 0) return labels.inProgress;
      return labels.todo;
    };
  }

  const drafts: AsanaTaskDraft[] = [];
  for (const task of tasks) {
    const section = sectionFor(task);
    const draft: AsanaTaskDraft = {
      name: clean(task.name) || "Task",
      notes: asanaTaskNotes(task, labels),
      section,
      taskId: task.id,
      wbs: clean(task.wbs),
    };
    const dueOn = asanaDueOn(task);
    if (dueOn) draft.dueOn = dueOn;
    drafts.push(draft);
  }

  return {
    name: clean(ws.name) || "ClearPath project",
    sections: sectionNames,
    tasks: drafts,
  };
}
