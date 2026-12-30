/**
 * Pure mapping from a ClearPath plan to Jira issue payloads.
 *
 * No network, database or environment access here. The export code turns the
 * draft into real Jira issues with the Jira Cloud REST API v3.
 */
import type { Task, Workspace } from "./types";

/** Text used in the issue description and priority words. Override for other languages. */
export type JiraLabelSet = {
  owner: string;
  duration: string;
  days: string;
  start: string;
  finish: string;
  deliverable: string;
  priority: string;
  notes: string;
  subtasks: string;
  low: string;
  medium: string;
  high: string;
  critical: string;
};

export const DEFAULT_JIRA_LABELS: JiraLabelSet = {
  owner: "Owner",
  duration: "Duration",
  days: "days",
  start: "Start",
  finish: "Finish",
  deliverable: "Deliverable",
  priority: "Priority",
  notes: "Notes",
  subtasks: "Subtasks",
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

/** Atlassian Document Format node. Only the node types this app builds are listed. */
export type AdfNode = {
  type: string;
  text?: string;
  content?: AdfNode[];
};

export type AdfDoc = {
  type: "doc";
  version: 1;
  content: AdfNode[];
};

export type JiraSiteResult =
  | { ok: true; siteUrl: string; host: string }
  | { ok: false; error: string };

/**
 * Check and clean a Jira Cloud site URL.
 * It must use https, have a host that ends with .atlassian.net, and have no path.
 * A trailing slash is trimmed and the host is lowercased.
 */
export function normalizeJiraSiteUrl(raw: unknown): JiraSiteResult {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) {
    return { ok: false, error: "The Jira site URL is missing. Use https://yourteam.atlassian.net." };
  }
  const trimmed = text.replace(/\/+$/, "");
  if (!/^https:\/\//i.test(trimmed)) {
    return { ok: false, error: "The Jira site URL must start with https://. Use https://yourteam.atlassian.net." };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, error: "The Jira site URL is not valid. Use https://yourteam.atlassian.net." };
  }
  if (url.protocol !== "https:") {
    return { ok: false, error: "The Jira site URL must start with https://. Use https://yourteam.atlassian.net." };
  }
  if (url.username || url.password) {
    return { ok: false, error: "Do not put a user name or password in the Jira site URL." };
  }
  const host = url.hostname.toLowerCase();
  if (!host.endsWith(".atlassian.net") || host.length <= ".atlassian.net".length) {
    return { ok: false, error: "The Jira site URL must be a Jira Cloud site. The address must end with .atlassian.net." };
  }
  if ((url.pathname && url.pathname !== "/") || url.search || url.hash) {
    return { ok: false, error: "Use only the Jira site address, with no path. For example https://yourteam.atlassian.net." };
  }
  return { ok: true, siteUrl: `https://${host}`, host };
}

/** Host name of a saved site URL, or the input text if it cannot be parsed. */
export function jiraHost(siteUrl: string): string {
  try {
    return new URL(siteUrl).hostname.toLowerCase();
  } catch {
    return siteUrl;
  }
}

/** Jira Cloud Basic auth header value: base64 of "email:apiToken". */
export function jiraAuthHeader(email: string, token: string): string {
  return `Basic ${Buffer.from(`${email}:${token}`, "utf8").toString("base64")}`;
}

/** Board list page for a project. */
export function jiraProjectUrl(siteUrl: string, projectKey: string): string {
  const base = siteUrl.trim().replace(/\/+$/, "");
  return `${base}/jira/software/projects/${encodeURIComponent(projectKey)}/boards`;
}

/** Browse page for one issue. */
export function jiraIssueUrl(siteUrl: string, issueKey: string): string {
  const base = siteUrl.trim().replace(/\/+$/, "");
  return `${base}/browse/${encodeURIComponent(issueKey)}`;
}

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

/** Priority key of a task (low, medium, high or critical), or undefined when the task has no priority. */
export function jiraTaskPriorityKey(task: Task): "low" | "medium" | "high" | "critical" | undefined {
  const priority = (task as RawTask).priority;
  if (priority === "low") return "low";
  if (priority === "medium") return "medium";
  if (priority === "high") return "high";
  if (priority === "critical") return "critical";
  return undefined;
}

/** Priority word for a task in the selected language, or undefined when the task has no priority. */
export function jiraPriorityLabel(task: Task, labels: JiraLabelSet = DEFAULT_JIRA_LABELS): string | undefined {
  const key = jiraTaskPriorityKey(task);
  return key ? labels[key] : undefined;
}

/** Due day (YYYY-MM-DD) from the task finish date, or undefined when the task has no finish date. */
export function jiraDueDate(task: Task): string | undefined {
  const finish = clean(task.finish);
  if (!finish) return undefined;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(finish);
  return match ? match[1] : undefined;
}

/**
 * Issue labels: always "clearpath", then the lowercased phase name with spaces
 * replaced by hyphens (for example "phase-design"), then the priority word
 * lowercased when the task has a priority. No duplicates.
 */
export function jiraLabels(task: Task): string[] {
  const labels: string[] = ["clearpath"];
  const phase = clean(task.phase);
  if (phase) {
    const tag = `phase-${phase.toLowerCase().replace(/\s+/g, "-")}`;
    if (!labels.includes(tag)) labels.push(tag);
  }
  const priority = jiraTaskPriorityKey(task);
  if (priority && !labels.includes(priority)) labels.push(priority);
  return labels;
}

function adfText(text: string): AdfNode {
  return { type: "text", text };
}

function adfParagraph(text: string): AdfNode {
  return { type: "paragraph", content: [adfText(text)] };
}

function adfBulletList(items: string[]): AdfNode {
  return {
    type: "bulletList",
    content: items.map((item) => ({
      type: "listItem",
      content: [adfParagraph(item)],
    })),
  };
}

/**
 * Issue description as an Atlassian Document Format document.
 * Each field that has a value is its own paragraph. Subtasks are a bullet list.
 */
export function buildJiraDescription(task: Task, labels: JiraLabelSet = DEFAULT_JIRA_LABELS): AdfDoc {
  const content: AdfNode[] = [];
  const owner = clean(task.assignee);
  if (owner) content.push(adfParagraph(`${labels.owner}: ${owner}`));
  const duration = Math.max(0, Math.round(Number(task.duration) || 0));
  content.push(adfParagraph(`${labels.duration}: ${duration} ${labels.days}`));
  const start = clean(task.start);
  if (start) content.push(adfParagraph(`${labels.start}: ${start}`));
  const finish = clean(task.finish);
  if (finish) content.push(adfParagraph(`${labels.finish}: ${finish}`));
  const deliverable = clean(task.deliverable);
  if (deliverable) content.push(adfParagraph(`${labels.deliverable}: ${deliverable}`));
  const priority = jiraPriorityLabel(task, labels);
  if (priority) content.push(adfParagraph(`${labels.priority}: ${priority}`));
  const notes = clean(task.notes);
  if (notes) content.push(adfParagraph(`${labels.notes}: ${notes}`));
  const subtasks = taskSubtasks(task);
  if (subtasks.length) {
    content.push(adfParagraph(`${labels.subtasks}:`));
    content.push(adfBulletList(subtasks.map((item) => item.name)));
  }
  return { type: "doc", version: 1, content };
}

export type JiraIssuePayload = {
  fields: {
    project: { key: string };
    summary: string;
    description: AdfDoc;
    issuetype: { name: string };
    labels: string[];
    duedate?: string;
  };
};

/** Request body for POST /rest/api/3/issue, wrapped in {"fields": ...}. */
export function buildJiraIssuePayload(
  task: Task,
  projectKey: string,
  issueTypeName = "Task",
  labels: JiraLabelSet = DEFAULT_JIRA_LABELS,
): JiraIssuePayload {
  const fields: JiraIssuePayload["fields"] = {
    project: { key: clean(projectKey) },
    summary: clean(task.name) || "Task",
    description: buildJiraDescription(task, labels),
    issuetype: { name: clean(issueTypeName) || "Task" },
    labels: jiraLabels(task),
  };
  const due = jiraDueDate(task);
  if (due) fields.duedate = due;
  return { fields };
}

/**
 * Pick the "Task" issue type from a project's issue types.
 * Exact name "Task" wins; a case-insensitive "task" match is the fallback.
 * Returns the project's own name text, or null when there is no Task type.
 */
export function pickJiraTaskIssueType(issueTypes: { name?: unknown }[] | unknown): string | null {
  if (!Array.isArray(issueTypes)) return null;
  const names: string[] = [];
  for (const entry of issueTypes) {
    if (!entry || typeof entry !== "object") continue;
    const name = clean((entry as { name?: unknown }).name);
    if (name) names.push(name);
  }
  const exact = names.find((n) => n === "Task");
  if (exact) return exact;
  const loose = names.find((n) => n.toLowerCase() === "task");
  return loose || null;
}

export type JiraTaskDraft = {
  name: string;
  fields: JiraIssuePayload["fields"];
  taskId: string;
};

/** Build the issue payloads for a plan in task order. Used by the export. */
export function buildJiraIssues(
  ws: Pick<Workspace, "tasks">,
  projectKey: string,
  issueTypeName = "Task",
  labels: JiraLabelSet = DEFAULT_JIRA_LABELS,
): JiraTaskDraft[] {
  const tasks = Array.isArray(ws.tasks) ? ws.tasks : [];
  return tasks.map((task) => {
    const payload = buildJiraIssuePayload(task, projectKey, issueTypeName, labels);
    return { name: payload.fields.summary, fields: payload.fields, taskId: task.id };
  });
}
