/**
 * Pure mapping from a ClearPath plan to a Monday.com board draft.
 *
 * No network, database or environment access here. The export code turns the
 * draft into a real Monday board with groups, columns and items.
 */
import type { Task, Workspace } from "./types";

/** Text used in column titles, group names, item descriptions and priority labels. Override for other languages. */
export type MondayLabelSet = {
  description: string;
  dueDate: string;
  priority: string;
  owner: string;
  duration: string;
  days: string;
  start: string;
  finish: string;
  deliverable: string;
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

export const DEFAULT_MONDAY_LABELS: MondayLabelSet = {
  description: "Description",
  dueDate: "Due date",
  priority: "Priority",
  owner: "Owner",
  duration: "Duration",
  days: "days",
  start: "Start",
  finish: "Finish",
  deliverable: "Deliverable",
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

export type MondayColumnKey = "description" | "dueDate" | "priority" | "owner";

export type MondayColumnDraft = {
  key: MondayColumnKey;
  title: string;
  type: "long_text" | "date" | "status" | "text";
  /** JSON string with the status labels, for create_column defaults. Status column only. */
  defaults?: string;
};

export type MondayColumnValues = {
  description?: { text: string };
  dueDate?: { date: string };
  priority?: { label: string };
  owner?: { text: string };
};

export type MondayItemDraft = {
  name: string;
  taskId: string;
  wbs: string;
  /** Column values keyed by column key. The export code replaces each key with the real Monday column id. */
  columnValues: MondayColumnValues;
};

export type MondayGroupDraft = { name: string; items: MondayItemDraft[] };

export type MondayBoardDraft = {
  name: string;
  columns: MondayColumnDraft[];
  groups: MondayGroupDraft[];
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

/** Item description with owner, duration, dates, deliverable, notes and a subtask checklist. */
export function mondayTaskDescription(task: Task, labels: MondayLabelSet = DEFAULT_MONDAY_LABELS): string {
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

/** Priority label for a task, or undefined when the task has no priority. */
export function mondayPriorityLabel(task: Task, labels: MondayLabelSet = DEFAULT_MONDAY_LABELS): string | undefined {
  const priority = (task as RawTask).priority;
  if (priority === "low") return labels.low;
  if (priority === "medium") return labels.medium;
  if (priority === "high") return labels.high;
  if (priority === "critical") return labels.critical;
  return undefined;
}

function taskDue(task: Task): string | undefined {
  const finish = clean(task.finish);
  if (!finish) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(finish);
  return match ? match[1] : undefined;
}

/** Defaults for the Priority status column: Low, Medium, High, Critical. */
export function priorityColumnDefaults(labels: MondayLabelSet = DEFAULT_MONDAY_LABELS): string {
  return JSON.stringify({
    labels: [
      { label: labels.low, color: "green" },
      { label: labels.medium, color: "yellow" },
      { label: labels.high, color: "orange" },
      { label: labels.critical, color: "red" },
    ],
  });
}

/**
 * Build the Monday board draft for a plan.
 * - Groups follow the plan phases in the order they first appear.
 * - Tasks with no phase go to a General group when other tasks have phases.
 * - If no task has a phase, use To Do, In Progress and Done (by progress).
 * - Items keep the task order. Each item has a name and column values for
 *   Description, Due date (when set), Priority (when set) and Owner (when set).
 * - The Owner column is added only when at least one task has an owner.
 */
export function buildMondayBoard(
  ws: Pick<Workspace, "name" | "tasks"> & Partial<Pick<Workspace, "client" | "brief">>,
  labels: MondayLabelSet = DEFAULT_MONDAY_LABELS,
): MondayBoardDraft {
  const tasks = Array.isArray(ws.tasks) ? ws.tasks : [];
  const phases: string[] = [];
  for (const task of tasks) {
    const phase = clean(task.phase);
    if (phase && !phases.includes(phase)) phases.push(phase);
  }

  const hasPhases = phases.length > 0;
  let groupNames: string[];
  let groupNameFor: (task: Task) => string;

  if (hasPhases) {
    const tasksWithoutPhase = tasks.some((task) => !clean(task.phase));
    groupNames = tasksWithoutPhase ? [...phases, labels.general] : [...phases];
    groupNameFor = (task) => clean(task.phase) || labels.general;
  } else {
    groupNames = [labels.todo, labels.inProgress, labels.done];
    groupNameFor = (task) => {
      const progress = Number(task.progress) || 0;
      if (progress >= 100) return labels.done;
      if (progress > 0) return labels.inProgress;
      return labels.todo;
    };
  }

  const hasOwners = tasks.some((task) => clean(task.assignee) !== "");
  const columns: MondayColumnDraft[] = [
    { key: "description", title: labels.description, type: "long_text" },
    { key: "dueDate", title: labels.dueDate, type: "date" },
    { key: "priority", title: labels.priority, type: "status", defaults: priorityColumnDefaults(labels) },
  ];
  if (hasOwners) columns.push({ key: "owner", title: labels.owner, type: "text" });

  const groups: MondayGroupDraft[] = groupNames.map((name) => ({ name, items: [] }));
  const groupByName = new Map(groups.map((group) => [group.name, group]));

  for (const task of tasks) {
    const group = groupByName.get(groupNameFor(task));
    if (!group) continue;
    const columnValues: MondayColumnValues = {
      description: { text: mondayTaskDescription(task, labels) },
    };
    const due = taskDue(task);
    if (due) columnValues.dueDate = { date: due };
    const priority = mondayPriorityLabel(task, labels);
    if (priority) columnValues.priority = { label: priority };
    const owner = clean(task.assignee);
    if (owner) columnValues.owner = { text: owner };
    group.items.push({
      name: clean(task.name) || "Task",
      taskId: task.id,
      wbs: clean(task.wbs),
      columnValues,
    });
  }

  return {
    name: clean(ws.name) || "ClearPath project",
    columns,
    groups,
  };
}
