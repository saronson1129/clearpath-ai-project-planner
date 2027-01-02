/**
 * Pure mapping from a ClearPath plan to a Trello board draft.
 *
 * No network, database or environment access here. The API route turns the draft
 * into real Trello lists, cards, labels and checklists.
 */
import type { Task, Workspace } from "./types";

/** Text used in board labels, list names and card descriptions. Override for other languages. */
export type TrelloLabelSet = {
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
  high: string;
  medium: string;
  low: string;
  subtasks: string;
  boardDescription: string;
};

export const DEFAULT_TRELLO_LABELS: TrelloLabelSet = {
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
  high: "High priority",
  medium: "Medium priority",
  low: "Low priority",
  subtasks: "Subtasks",
  boardDescription: "Exported from ClearPath Project & Benefits Solutions.",
};

export type TrelloChecklistItemDraft = { name: string; complete: boolean };
export type TrelloChecklistDraft = { name: string; items: TrelloChecklistItemDraft[] };

export type TrelloCardDraft = {
  name: string;
  desc: string;
  /** Plain day (YYYY-MM-DD) from the task finish date. */
  due?: string;
  /** Label names, for example "High priority". */
  labels: string[];
  checklists: TrelloChecklistDraft[];
  /** Position in the list, starting at 1. */
  pos: number;
  taskId: string;
  wbs: string;
};

export type TrelloListDraft = {
  name: string;
  /** Position in the board, starting at 1. */
  pos: number;
  cards: TrelloCardDraft[];
};

export type TrelloBoardDraft = {
  name: string;
  desc: string;
  lists: TrelloListDraft[];
};

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Card description with owner, duration, dates, deliverable and notes. */
export function trelloTaskDescription(task: Task, labels: TrelloLabelSet = DEFAULT_TRELLO_LABELS): string {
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
  return lines.join("\n");
}

function priorityLabel(task: Task, labels: TrelloLabelSet): string | undefined {
  const priority = (task as Task & { priority?: unknown }).priority;
  if (priority === "high") return labels.high;
  if (priority === "medium") return labels.medium;
  if (priority === "low") return labels.low;
  return undefined;
}

function taskChecklists(task: Task, labels: TrelloLabelSet): TrelloChecklistDraft[] {
  const raw = (task as Task & { subtasks?: unknown }).subtasks;
  if (!Array.isArray(raw) || raw.length === 0) return [];
  const items: TrelloChecklistItemDraft[] = [];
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
  if (!items.length) return [];
  return [{ name: labels.subtasks, items }];
}

function taskDue(task: Task): string | undefined {
  const finish = clean(task.finish);
  if (!finish) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(finish);
  return match ? match[1] : undefined;
}

/**
 * Build the Trello board draft for a plan.
 * - Lists follow the plan phases in the order they first appear.
 * - If no task has a phase, use To Do, In Progress and Done (by progress).
 * - Cards keep the task order. Each card has name, description, due date, priority
 *   label (when the task has a priority) and a checklist (when the task has subtasks).
 */
export function buildTrelloBoard(
  ws: Pick<Workspace, "name" | "tasks"> & Partial<Pick<Workspace, "client" | "brief">>,
  labels: TrelloLabelSet = DEFAULT_TRELLO_LABELS,
): TrelloBoardDraft {
  const tasks = Array.isArray(ws.tasks) ? ws.tasks : [];
  const phases: string[] = [];
  for (const task of tasks) {
    const phase = clean(task.phase);
    if (phase && !phases.includes(phase)) phases.push(phase);
  }

  const hasPhases = phases.length > 0;
  let listNames: string[];
  let listNameFor: (task: Task) => string;

  if (hasPhases) {
    const tasksWithoutPhase = tasks.some((task) => !clean(task.phase));
    listNames = tasksWithoutPhase ? [...phases, labels.general] : [...phases];
    listNameFor = (task) => clean(task.phase) || labels.general;
  } else {
    listNames = [labels.todo, labels.inProgress, labels.done];
    listNameFor = (task) => {
      const progress = Number(task.progress) || 0;
      if (progress >= 100) return labels.done;
      if (progress > 0) return labels.inProgress;
      return labels.todo;
    };
  }

  const lists: TrelloListDraft[] = listNames.map((name, index) => ({ name, pos: index + 1, cards: [] as TrelloCardDraft[] }));
  const listByName = new Map(lists.map((list) => [list.name, list]));

  for (const task of tasks) {
    const list = listByName.get(listNameFor(task));
    if (!list) continue;
    const priority = priorityLabel(task, labels);
    const due = taskDue(task);
    const card: TrelloCardDraft = {
      name: clean(task.name) || "Task",
      desc: trelloTaskDescription(task, labels),
      labels: priority ? [priority] : [],
      checklists: taskChecklists(task, labels),
      pos: list.cards.length + 1,
      taskId: task.id,
      wbs: clean(task.wbs),
    };
    if (due) card.due = due;
    list.cards.push(card);
  }

  return {
    name: clean(ws.name) || "ClearPath project",
    desc: labels.boardDescription,
    lists,
  };
}
