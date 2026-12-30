export type Language = "en" | "es" | "fr" | "de" | "pt" | "it";
export const LANGUAGES: Language[] = ["en", "es", "fr", "de", "pt", "it"];
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  de: "Deutsch",
  pt: "Português",
  it: "Italiano",
};

export type CraidType = "constraint" | "risk" | "assumption" | "issue" | "dependency";
export type Level = "low" | "medium" | "high";
export type CraidStatus = "open" | "mitigating" | "closed";
export type CraidItem = {
  id: string;
  type: CraidType;
  title: string;
  description: string;
  owner: string;
  probability?: Level;
  impact?: Level;
  status: CraidStatus;
  dueDate?: string;
};

/* ---------- Scheduling model ---------- */

export type DependencyType = "FS" | "SS" | "FF" | "SF";
export type DayType = "working" | "calendar";
export type Dependency = { taskId: string; type: DependencyType; lag: number };

export type ProjectCalendar = {
  /** Weekday numbers, 0 = Sunday ... 6 = Saturday. Default Monday-Friday = [1,2,3,4,5]. */
  workingDays: number[];
  /** Holiday dates (YYYY-MM-DD). No work is scheduled on these days. */
  holidays: string[];
};

export const DEFAULT_CALENDAR: ProjectCalendar = { workingDays: [1, 2, 3, 4, 5], holidays: [] };

export type Methodology = "waterfall" | "agile" | "hybrid" | "scrum" | "kanban";
export const METHODOLOGIES: Methodology[] = ["waterfall", "agile", "hybrid", "scrum", "kanban"];

export type Task = {
  id: string;
  wbs: string;
  name: string;
  phase: string;
  assignee: string;
  /** Start date. Set by the scheduling engine, never by generated text. */
  start: string;
  /** Finish date (inclusive). Set by the scheduling engine. */
  finish: string;
  /** Duration in working days (or calendar days when durationType = "calendar"). */
  duration: number;
  durationType?: DayType;
  dependencies: Dependency[];
  progress: number; // 0-100
  milestone?: boolean;
  baselineStart?: string;
  baselineFinish?: string;
  constraintStart?: string;
  notes?: string;
  deliverable?: string;
  /** Optional priority label for tool integrations. */
  priority?: Level;
  /** Optional subtasks for tool integrations (Trello checklist). */
  subtasks?: string[];
};

export type Milestone = {
  id: string;
  name: string;
  date: string;
  status: "planned" | "at_risk" | "done";
  taskId?: string;
};

export type BudgetItem = {
  id: string;
  category: string;
  description: string;
  planned: number;
  actual: number;
  date?: string;
};

export type Stakeholder = {
  id: string;
  name: string;
  role: string;
  organization: string;
  email: string;
  influence: Level;
  interest: Level;
  communication: string;
};

export type CommEntry = {
  id: string;
  date: string;
  type: "email" | "meeting" | "call" | "report" | "other";
  audience: string;
  subject: string;
  summary: string;
  followUp?: string;
};

export type ToolProvider = "asana" | "jira" | "trello" | "monday";
export type ToolConnection = {
  id: string;
  provider: ToolProvider;
  status: "not_connected" | "pending" | "connected";
  workspaceName?: string;
  externalId?: string;
  lastSync?: string;
  note?: string;
};

export type Workspace = {
  schemaVersion?: number;
  id: string;
  name: string;
  client: string;
  brief: string;
  startDate: string;
  currency: string;
  createdAt: string;
  ownerId: string;
  /* Project details (added in v2) */
  methodology?: Methodology | string;
  calendar?: ProjectCalendar;
  team?: string[];
  inputLanguage?: Language;
  outputLanguage?: Language;
  targetEndDate?: string;
  scope?: string;
  objectives?: string[];
  deliverables?: string[];
  plannerMode?: "rules" | "ai";
  baselineSetAt?: string;
  /* Data */
  tasks: Task[];
  milestones: Milestone[];
  craid: CraidItem[];
  budget: BudgetItem[];
  stakeholders: Stakeholder[];
  comms: CommEntry[];
  connections: ToolConnection[];
};

export const COLLECTIONS = [
  "tasks",
  "milestones",
  "craid",
  "budget",
  "stakeholders",
  "comms",
  "connections",
] as const;
export type Collection = (typeof COLLECTIONS)[number];

export const CRAID_TYPES: CraidType[] = ["constraint", "risk", "assumption", "issue", "dependency"];
export const TOOL_PROVIDERS: ToolProvider[] = ["asana", "jira", "trello", "monday"];

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/* ---------- Normalization (accepts v1 data and imported JSON) ---------- */

export function normalizeCalendar(cal?: Partial<ProjectCalendar> | null): ProjectCalendar {
  const wd = Array.isArray(cal?.workingDays)
    ? Array.from(new Set(cal!.workingDays.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))).sort()
    : DEFAULT_CALENDAR.workingDays;
  const hol = Array.isArray(cal?.holidays)
    ? Array.from(new Set(cal!.holidays.filter((h): h is string => typeof h === "string" && /^\d{4}-\d{2}-\d{2}$/.test(h)))).sort()
    : [];
  return { workingDays: wd.length ? wd : [...DEFAULT_CALENDAR.workingDays], holidays: hol };
}

export function normalizeDependency(dep: unknown): Dependency | null {
  if (typeof dep === "string" && dep) return { taskId: dep, type: "FS", lag: 0 };
  if (dep && typeof dep === "object") {
    const d = dep as Record<string, unknown>;
    const taskId = typeof d.taskId === "string" ? d.taskId : typeof d.id === "string" ? d.id : "";
    if (!taskId) return null;
    const type = d.type === "SS" || d.type === "FF" || d.type === "SF" ? d.type : "FS";
    const lag = Number(d.lag);
    return { taskId, type, lag: Number.isFinite(lag) ? lag : 0 };
  }
  return null;
}

export function normalizeTask(t: Partial<Task> & { id: string }): Task {
  const deps = Array.isArray(t.dependencies) ? (t.dependencies.map(normalizeDependency).filter(Boolean) as Dependency[]) : [];
  const duration = Math.max(0, Math.round(Number(t.duration) || 0));
  return {
    id: t.id,
    wbs: String(t.wbs ?? ""),
    name: String(t.name ?? "Task"),
    phase: String(t.phase ?? ""),
    assignee: String(t.assignee ?? ""),
    start: String(t.start ?? ""),
    finish: String(t.finish ?? t.start ?? ""),
    duration,
    durationType: t.durationType === "calendar" ? "calendar" : "working",
    dependencies: deps,
    progress: Math.max(0, Math.min(100, Math.round(Number(t.progress) || 0))),
    milestone: Boolean(t.milestone),
    baselineStart: t.baselineStart || undefined,
    baselineFinish: t.baselineFinish || undefined,
    constraintStart: t.constraintStart || undefined,
    notes: t.notes || undefined,
    deliverable: t.deliverable || undefined,
    priority: t.priority === "low" || t.priority === "medium" || t.priority === "high" ? t.priority : undefined,
    subtasks: Array.isArray(t.subtasks) ? t.subtasks.map((s) => String(s)).filter(Boolean) : undefined,
  };
}

export function normalizeWorkspace(ws: Workspace): Workspace {
  return {
    ...ws,
    schemaVersion: 1,
    methodology: ws.methodology || "waterfall",
    calendar: normalizeCalendar(ws.calendar),
    team: Array.isArray(ws.team) ? ws.team : [],
    inputLanguage: (ws.inputLanguage || "en") as Language,
    outputLanguage: (ws.outputLanguage || "en") as Language,
    objectives: Array.isArray(ws.objectives) ? ws.objectives : [],
    deliverables: Array.isArray(ws.deliverables) ? ws.deliverables : [],
    tasks: (ws.tasks || []).map((t) => normalizeTask(t)),
    milestones: (ws.milestones || []).map((m) => ({ ...m, status: m.status || "planned" })),
    craid: ws.craid || [],
    budget: (ws.budget || []).map((b) => ({ ...b, planned: Number(b.planned) || 0, actual: Number(b.actual) || 0 })),
    stakeholders: ws.stakeholders || [],
    comms: ws.comms || [],
    connections: ws.connections || [],
  };
}
