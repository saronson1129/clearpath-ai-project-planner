import { createClient } from "@supabase/supabase-js";
import { DEMO_USER_ID, supabaseConfigured } from "./env";
import { readDemoDb, writeDemoDb, type DemoDB, type DemoProfile } from "./demoDb";
import { serviceKey } from "./serviceDb";
import { scheduleWorkspace, setBaseline } from "./schedule";
import { createSupabaseServerClient } from "./supabase/server";
import { normalizeDependency, normalizeWorkspace, TOOL_PROVIDERS, uid } from "./types";
import type { Collection, DependencyType, Language, Methodology, ProjectCalendar, Task, Workspace } from "./types";

export type Profile = DemoProfile;

/** Owner id plus whether to use the service role (member access on a shared workspace). */
export type StoreAccess = { ownerId: string; admin: boolean };

type DbClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function dataClient(admin: boolean): Promise<DbClient> {
  if (!admin) return createSupabaseServerClient();
  const key = serviceKey();
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing. Shared workspaces need this key on the server.");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as DbClient;
}

const TABLES: Record<Collection, string> = {
  tasks: "tasks",
  milestones: "milestones",
  craid: "craid_items",
  budget: "budget_items",
  stakeholders: "stakeholders",
  comms: "comm_entries",
  connections: "tool_connections",
};

type Row = Record<string, unknown>;

/* ---------------- Table mapping ---------------- */

export function itemToRow(collection: Collection, item: Row, wsId: string, userId: string): Row {
  const base: Row = { id: item.id, workspace_id: wsId, user_id: userId };
  switch (collection) {
    case "tasks": {
      const deps = (Array.isArray(item.dependencies) ? item.dependencies : [])
        .map((d: unknown) => normalizeDependency(d))
        .filter(Boolean);
      return {
        ...base,
        wbs: item.wbs ?? "",
        name: item.name ?? "Task",
        phase: item.phase ?? "",
        assignee: item.assignee ?? "",
        start: item.start || null,
        finish: item.finish || null,
        duration: Number(item.duration) || 0,
        duration_type: item.durationType === "calendar" ? "calendar" : "working",
        dependencies: deps,
        progress: Number(item.progress) || 0,
        milestone: Boolean(item.milestone),
        baseline_start: item.baselineStart || null,
        baseline_finish: item.baselineFinish || null,
        constraint_start: item.constraintStart || null,
        notes: item.notes || null,
        deliverable: item.deliverable || null,
        priority: item.priority || null,
        subtasks: Array.isArray(item.subtasks) ? item.subtasks : [],
      };
    }
    case "milestones":
      return { ...base, name: item.name, date: item.date || null, status: item.status, task_id: item.taskId || null };
    case "craid":
      return { ...base, type: item.type, title: item.title, description: item.description ?? "", owner: item.owner ?? "", probability: item.probability || null, impact: item.impact || null, status: item.status, due_date: item.dueDate || null };
    case "budget":
      return { ...base, category: item.category, description: item.description, planned: Number(item.planned) || 0, actual: Number(item.actual) || 0, date: item.date || null };
    case "stakeholders":
      return { ...base, name: item.name ?? "", role: item.role ?? "", organization: item.organization ?? "", email: item.email || "", influence: item.influence, interest: item.interest, communication: item.communication ?? "" };
    case "comms":
      return { ...base, date: item.date || null, type: item.type, audience: item.audience ?? "", subject: item.subject, summary: item.summary ?? "", follow_up: item.followUp || null };
    case "connections":
      return { ...base, provider: item.provider, status: item.status, workspace_name: item.workspaceName || null, external_id: item.externalId || null, last_sync: item.lastSync || null, note: item.note || null };
  }
}

export function rowToItem(collection: Collection, r: Row): Row {
  const base: Row = { id: r.id };
  switch (collection) {
    case "tasks": {
      const deps = (Array.isArray(r.dependencies) ? r.dependencies : [])
        .map((d: unknown) => normalizeDependency(d))
        .filter(Boolean);
      return {
        ...base,
        wbs: r.wbs ?? "",
        name: r.name,
        phase: r.phase ?? "",
        assignee: r.assignee ?? "",
        start: r.start || "",
        finish: r.finish || r.start || "",
        duration: Number(r.duration) || 0,
        durationType: r.duration_type === "calendar" ? "calendar" : "working",
        dependencies: deps,
        progress: Number(r.progress) || 0,
        milestone: Boolean(r.milestone),
        baselineStart: r.baseline_start || undefined,
        baselineFinish: r.baseline_finish || undefined,
        constraintStart: r.constraint_start || undefined,
        notes: r.notes || undefined,
        deliverable: r.deliverable || undefined,
        priority: r.priority === "low" || r.priority === "medium" || r.priority === "high" ? r.priority : undefined,
        subtasks: Array.isArray(r.subtasks) ? r.subtasks.map((s) => String(s)) : undefined,
      };
    }
    case "milestones":
      return { ...base, name: r.name, date: r.date, status: r.status, taskId: r.task_id || undefined };
    case "craid":
      return { ...base, type: r.type, title: r.title, description: r.description ?? "", owner: r.owner ?? "", probability: r.probability || undefined, impact: r.impact || undefined, status: r.status, dueDate: r.due_date || undefined };
    case "budget":
      return { ...base, category: r.category, description: r.description, planned: Number(r.planned) || 0, actual: Number(r.actual) || 0, date: r.date || undefined };
    case "stakeholders":
      return { ...base, name: r.name ?? "", role: r.role, organization: r.organization ?? "", email: r.email || "", influence: r.influence, interest: r.interest, communication: r.communication ?? "" };
    case "comms":
      return { ...base, date: r.date, type: r.type, audience: r.audience ?? "", subject: r.subject, summary: r.summary ?? "", followUp: r.follow_up || undefined };
    case "connections":
      return { ...base, provider: r.provider, status: r.status, workspaceName: r.workspace_name || undefined, externalId: r.external_id || undefined, lastSync: r.last_sync || undefined, note: r.note || undefined };
  }
}

function workspaceMetaToRow(ws: Workspace): Row {
  return {
    name: ws.name,
    client: ws.client,
    brief: ws.brief,
    start_date: ws.startDate || null,
    currency: ws.currency,
    methodology: ws.methodology || "waterfall",
    calendar: ws.calendar || null,
    team: ws.team || [],
    input_language: ws.inputLanguage || "en",
    output_language: ws.outputLanguage || "en",
    target_end_date: ws.targetEndDate || null,
    scope: ws.scope || null,
    objectives: ws.objectives || [],
    deliverables: ws.deliverables || [],
    planner_mode: ws.plannerMode || "rules",
    baseline_set_at: ws.baselineSetAt || null,
  };
}

function assembleWorkspace(r: Row, byCol: Record<Collection, Row[]>): Workspace {
  const pick = (c: Collection) => (byCol[c] || []).filter((x) => x.workspace_id === r.id).map((x) => rowToItem(c, x));
  const ws = {
    schemaVersion: 1,
    id: r.id as string,
    name: (r.name as string) || "",
    client: (r.client as string) || "",
    brief: (r.brief as string) || "",
    startDate: (r.start_date as string) || "",
    currency: (r.currency as string) || "USD",
    createdAt: (r.created_at as string) || new Date().toISOString(),
    ownerId: (r.user_id as string) || "",
    methodology: (r.methodology as string) || "waterfall",
    calendar: (r.calendar as ProjectCalendar) || undefined,
    team: (r.team as string[]) || [],
    inputLanguage: (r.input_language as Language) || "en",
    outputLanguage: (r.output_language as Language) || "en",
    targetEndDate: (r.target_end_date as string) || undefined,
    scope: (r.scope as string) || undefined,
    objectives: (r.objectives as string[]) || [],
    deliverables: (r.deliverables as string[]) || [],
    plannerMode: (r.planner_mode as "rules" | "ai") || "rules",
    baselineSetAt: (r.baseline_set_at as string) || undefined,
    tasks: pick("tasks"),
    milestones: pick("milestones"),
    craid: pick("craid"),
    budget: pick("budget"),
    stakeholders: pick("stakeholders"),
    comms: pick("comms"),
    connections: pick("connections"),
  } as unknown as Workspace;
  return normalizeWorkspace(ws);
}

/* ---------------- Workspaces ---------------- */

export async function listWorkspaces(userId: string): Promise<Workspace[]> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    return db.workspaces
      .filter((w) => w.ownerId === userId)
      .map((w) => normalizeWorkspace(w))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("workspaces").select("*").eq("user_id", userId).order("created_at", { ascending: false });
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const children = await Promise.all(
    (Object.keys(TABLES) as Collection[]).map(async (c) => {
      const { data: child } = await supabase.from(TABLES[c]).select("*").in("workspace_id", ids);
      return [c, child || []] as const;
    }),
  );
  const byCol = Object.fromEntries(children) as Record<Collection, Row[]>;
  return rows.map((r) => assembleWorkspace(r, byCol));
}

/** Load workspaces by id (owner or member). Member access uses the service role. */
export async function listWorkspacesByIds(workspaceIds: string[]): Promise<Workspace[]> {
  if (!workspaceIds.length) return [];
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const ids = new Set(workspaceIds);
    return db.workspaces
      .filter((w) => ids.has(w.id))
      .map((w) => normalizeWorkspace(w))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  const supabase = await dataClient(true);
  const { data, error } = await supabase.from("workspaces").select("*").in("id", workspaceIds).order("created_at", { ascending: false });
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const children = await Promise.all(
    (Object.keys(TABLES) as Collection[]).map(async (c) => {
      const { data: child } = await supabase.from(TABLES[c]).select("*").in("workspace_id", ids);
      return [c, child || []] as const;
    }),
  );
  const byCol = Object.fromEntries(children) as Record<Collection, Row[]>;
  return rows.map((r) => assembleWorkspace(r, byCol));
}

/** Owner or member read of one workspace. Always filters by workspace id and owner id. */
export async function getWorkspaceForActor(access: StoreAccess, id: string): Promise<Workspace | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const ws = db.workspaces.find((w) => w.id === id && w.ownerId === access.ownerId);
    return ws ? normalizeWorkspace(ws) : null;
  }
  const supabase = await dataClient(access.admin);
  const { data: row, error } = await supabase.from("workspaces").select("*").eq("id", id).eq("user_id", access.ownerId).maybeSingle();
  if (error) throw error;
  if (!row) return null;
  const children = await Promise.all(
    (Object.keys(TABLES) as Collection[]).map(async (c) => {
      const { data: child } = await supabase.from(TABLES[c]).select("*").eq("workspace_id", id);
      return [c, child || []] as const;
    }),
  );
  return assembleWorkspace(row, Object.fromEntries(children) as Record<Collection, Row[]>);
}

export async function getWorkspace(userId: string, id: string): Promise<Workspace | null> {
  return getWorkspaceForActor({ ownerId: userId, admin: false }, id);
}

export async function createWorkspace(wsInput: Workspace): Promise<Workspace> {
  const ws = normalizeWorkspace(wsInput);
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    db.workspaces.push(ws);
    writeDemoDb(db);
    return ws;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("workspaces").insert({
    id: ws.id,
    user_id: ws.ownerId,
    created_at: ws.createdAt,
    ...workspaceMetaToRow(ws),
  });
  if (error) throw error;
  for (const c of Object.keys(TABLES) as Collection[]) {
    const items = (ws[c] as unknown as Row[]) || [];
    if (!items.length) continue;
    const { error: childErr } = await supabase.from(TABLES[c]).insert(items.map((it) => itemToRow(c, it, ws.id, ws.ownerId)));
    if (childErr) throw childErr;
  }
  return ws;
}

export type WorkspaceMetaPatch = Partial<Pick<Workspace, "name" | "client" | "brief" | "startDate" | "currency" | "methodology" | "calendar" | "team" | "inputLanguage" | "outputLanguage" | "targetEndDate" | "scope" | "objectives" | "deliverables">>;

export async function updateWorkspaceMeta(userId: string, id: string, patch: WorkspaceMetaPatch): Promise<Workspace | null> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const idx = db.workspaces.findIndex((w) => w.id === id && w.ownerId === userId);
    if (idx < 0) return null;
    db.workspaces[idx] = normalizeWorkspace({ ...normalizeWorkspace(db.workspaces[idx]), ...patch } as Workspace);
    writeDemoDb(db);
    return db.workspaces[idx];
  }
  const supabase = await createSupabaseServerClient();
  const row: Row = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.client !== undefined) row.client = patch.client;
  if (patch.brief !== undefined) row.brief = patch.brief;
  if (patch.startDate !== undefined) row.start_date = patch.startDate;
  if (patch.currency !== undefined) row.currency = patch.currency;
  if (patch.methodology !== undefined) row.methodology = patch.methodology as Methodology;
  if (patch.calendar !== undefined) row.calendar = patch.calendar;
  if (patch.team !== undefined) row.team = patch.team;
  if (patch.inputLanguage !== undefined) row.input_language = patch.inputLanguage;
  if (patch.outputLanguage !== undefined) row.output_language = patch.outputLanguage;
  if (patch.targetEndDate !== undefined) row.target_end_date = patch.targetEndDate || null;
  if (patch.scope !== undefined) row.scope = patch.scope;
  if (patch.objectives !== undefined) row.objectives = patch.objectives;
  if (patch.deliverables !== undefined) row.deliverables = patch.deliverables;
  const { error } = await supabase.from("workspaces").update(row).eq("id", id).eq("user_id", userId);
  if (error) throw error;
  return getWorkspace(userId, id);
}

export async function deleteWorkspace(userId: string, id: string): Promise<boolean> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const before = db.workspaces.length;
    db.workspaces = db.workspaces.filter((w) => !(w.id === id && w.ownerId === userId));
    writeDemoDb(db);
    return db.workspaces.length < before;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("workspaces").delete().eq("id", id).eq("user_id", userId);
  if (error) throw error;
  return true;
}

/* ---------------- Child items ---------------- */

/** Owner or member upsert of one child item. Member writes keep user_id = owner id. */
export async function upsertItemForActor(access: StoreAccess, wsId: string, collection: Collection, item: Row): Promise<Row | null> {
  const withId: Row = { ...item, id: (item.id as string) || uid(collection.slice(0, 3)) };
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const ws = db.workspaces.find((w) => w.id === wsId && w.ownerId === access.ownerId);
    if (!ws) return null;
    const holder = ws as unknown as Record<string, Row[]>;
    const list = holder[collection] || [];
    const idx = list.findIndex((x) => x.id === withId.id);
    if (idx >= 0) list[idx] = { ...list[idx], ...withId };
    else list.push(withId);
    holder[collection] = list;
    writeDemoDb(db);
    return withId;
  }
  const supabase = await dataClient(access.admin);
  const { data, error } = await supabase
    .from(TABLES[collection])
    .upsert(itemToRow(collection, withId, wsId, access.ownerId))
    .select()
    .single();
  if (error) throw error;
  return rowToItem(collection, data);
}

export async function upsertItem(userId: string, wsId: string, collection: Collection, item: Row): Promise<Row | null> {
  return upsertItemForActor({ ownerId: userId, admin: false }, wsId, collection, item);
}

export async function deleteItemForActor(access: StoreAccess, wsId: string, collection: Collection, itemId: string): Promise<boolean> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const ws = db.workspaces.find((w) => w.id === wsId && w.ownerId === access.ownerId);
    if (!ws) return false;
    const holder = ws as unknown as Record<string, Row[]>;
    holder[collection] = (holder[collection] || []).filter((x) => x.id !== itemId);
    writeDemoDb(db);
    return true;
  }
  const supabase = await dataClient(access.admin);
  const { data, error } = await supabase
    .from(TABLES[collection])
    .delete()
    .eq("id", itemId)
    .eq("workspace_id", wsId)
    .eq("user_id", access.ownerId)
    .select("id");
  if (error) throw error;
  return (data || []).length > 0;
}

export async function deleteItem(userId: string, wsId: string, collection: Collection, itemId: string): Promise<boolean> {
  return deleteItemForActor({ ownerId: userId, admin: false }, wsId, collection, itemId);
}

/**
 * Recalculate the schedule with the engine and save changed task dates, milestone dates
 * and schedule variance. Called after every task, dependency or calendar change.
 */
export async function recalcWorkspaceForActor(access: StoreAccess, wsId: string): Promise<Workspace | null> {
  const ws = await getWorkspaceForActor(access, wsId);
  if (!ws) return null;
  const { workspace: next } = scheduleWorkspace(ws);

  const changedTasks: Task[] = [];
  for (let i = 0; i < ws.tasks.length; i++) {
    const a = ws.tasks[i];
    const b = next.tasks[i];
    if (a.start !== b.start || a.finish !== b.finish) changedTasks.push(b);
  }
  const changedMilestones = next.milestones.filter((m, i) => m.date !== ws.milestones[i]?.date);

  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const idx = db.workspaces.findIndex((w) => w.id === wsId && w.ownerId === access.ownerId);
    if (idx < 0) return null;
    db.workspaces[idx] = next;
    writeDemoDb(db);
    return next;
  }
  const supabase = await dataClient(access.admin);
  for (const t of changedTasks) {
    const { error } = await supabase.from("tasks").upsert(itemToRow("tasks", t as unknown as Row, wsId, access.ownerId));
    if (error) throw error;
  }
  for (const m of changedMilestones) {
    const { error } = await supabase.from("milestones").upsert(itemToRow("milestones", m as unknown as Row, wsId, access.ownerId));
    if (error) throw error;
  }
  return next;
}

export async function recalcWorkspace(userId: string, wsId: string): Promise<Workspace | null> {
  return recalcWorkspaceForActor({ ownerId: userId, admin: false }, wsId);
}

/** Save the current schedule dates as the project baseline. */
export async function saveBaseline(userId: string, wsId: string): Promise<Workspace | null> {
  const ws = await getWorkspace(userId, wsId);
  if (!ws) return null;
  const next = setBaseline(ws);
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const idx = db.workspaces.findIndex((w) => w.id === wsId && w.ownerId === userId);
    if (idx < 0) return null;
    db.workspaces[idx] = next;
    writeDemoDb(db);
    return next;
  }
  const supabase = await createSupabaseServerClient();
  await supabase.from("workspaces").update({ baseline_set_at: next.baselineSetAt }).eq("id", wsId).eq("user_id", userId);
  for (const t of next.tasks) {
    const { error } = await supabase.from("tasks").upsert(itemToRow("tasks", t as unknown as Row, wsId, userId));
    if (error) throw error;
  }
  return next;
}

/** Ensure every workspace has one placeholder connection per PM tool. */
export async function ensureConnections(userId: string, ws: Workspace): Promise<Workspace> {
  const have = new Set(ws.connections.map((c) => c.provider));
  const missing = TOOL_PROVIDERS.filter((p) => !have.has(p));
  if (!missing.length) return ws;
  for (const provider of missing) {
    const conn = { id: uid("con"), provider, status: "not_connected", note: "Placeholder connection. Add API details later." };
    const saved = await upsertItem(userId, ws.id, "connections", conn as unknown as Row);
    if (saved) ws.connections.push(saved as unknown as Workspace["connections"][number]);
  }
  return ws;
}

/* ---------------- Profiles / subscription ---------------- */

function defaultProfile(id: string, email?: string): Profile {
  const trial = new Date();
  trial.setDate(trial.getDate() + 14);
  return { id, email, plan: "trial", status: "trialing", trialEndsAt: trial.toISOString() };
}

export async function getProfile(userId: string, email?: string): Promise<Profile> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    if (!db.profiles[userId]) {
      db.profiles[userId] = defaultProfile(userId, email || "demo@clearpath.local");
      writeDemoDb(db);
    }
    return db.profiles[userId];
  }
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (data) {
    return {
      id: data.id,
      email: data.email || email,
      plan: (data.plan as Profile["plan"]) || "trial",
      status: data.status || "trialing",
      trialEndsAt: data.trial_ends_at || new Date().toISOString(),
      stripeCustomerId: data.stripe_customer_id || undefined,
      stripeSubscriptionId: data.stripe_subscription_id || undefined,
    };
  }
  const fresh = defaultProfile(userId, email);
  await supabase.from("profiles").upsert({
    id: userId, email: email || null, plan: fresh.plan, status: fresh.status, trial_ends_at: fresh.trialEndsAt,
  });
  return fresh;
}

export async function updateProfile(userId: string, patch: Partial<Profile>): Promise<void> {
  if (!supabaseConfigured()) {
    const db = readDemoDb();
    const cur = db.profiles[userId] || defaultProfile(userId);
    db.profiles[userId] = { ...cur, ...patch };
    writeDemoDb(db);
    return;
  }
  const supabase = await createSupabaseServerClient();
  const row: Row = {};
  if (patch.plan !== undefined) row.plan = patch.plan;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.trialEndsAt !== undefined) row.trial_ends_at = patch.trialEndsAt;
  if (patch.stripeCustomerId !== undefined) row.stripe_customer_id = patch.stripeCustomerId;
  if (patch.stripeSubscriptionId !== undefined) row.stripe_subscription_id = patch.stripeSubscriptionId;
  const { error } = await supabase.from("profiles").update(row).eq("id", userId);
  if (error) throw error;
}

export { DEMO_USER_ID };
export type { DemoDB, DependencyType };
