/**
 * Small Asana REST API client. Runs only on the server.
 * The user's personal access token comes from the token store.
 */

const ASANA_API = "https://app.asana.com/api/1.0";

export class AsanaApiError extends Error {
  status: number;
  /** Name of the export step that failed (workspace, project, section, task). */
  step?: string;
  constructor(status: number, message: string, step?: string) {
    super(message);
    this.name = "AsanaApiError";
    this.status = status;
    this.step = step;
  }
}

type AsanaReply<T> = {
  data?: T;
  errors?: { message?: string; help?: string }[];
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function asanaRequest<T>(
  token: string,
  method: "GET" | "POST",
  path: string,
  data?: Record<string, unknown>,
): Promise<T> {
  if (!token) throw new AsanaApiError(401, "Asana is not connected.");

  const init: RequestInit = {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    cache: "no-store",
  };
  if (data !== undefined) init.body = JSON.stringify({ data });

  // Short retry for a rate limit reply (429). Other replies are not retried,
  // so a create call is never sent twice after a server error.
  let res: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      res = await fetch(`${ASANA_API}${path}`, init);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new AsanaApiError(502, `Could not reach Asana: ${detail}`);
    }
    if (res.status === 429 && attempt < 2) {
      await sleep(500 * (attempt + 1));
      continue;
    }
    break;
  }
  if (!res) throw new AsanaApiError(502, "Asana API request failed.");

  const text = await res.text();
  let parsed: AsanaReply<T> | null = null;
  try {
    parsed = text ? (JSON.parse(text) as AsanaReply<T>) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new AsanaApiError(401, "Asana token rejected (401). Check your personal access token and connect again.");
    }
    const detail = parsed?.errors?.[0]?.message || text.slice(0, 200) || res.statusText;
    if (res.status === 429) {
      throw new AsanaApiError(429, `Asana rate limit reached (429). Wait a moment and try again. ${detail}`);
    }
    throw new AsanaApiError(res.status, `Asana API error (${res.status}): ${detail}`);
  }

  if (!parsed || parsed.data === undefined || parsed.data === null) {
    throw new AsanaApiError(502, "Asana returned an empty reply.");
  }
  // addTask replies with {"data": {}}, so an empty object is valid here.
  return parsed.data;
}

export type AsanaMe = { gid: string; name: string; email?: string };

/** Check a user token and get the Asana user behind it. */
export async function getAsanaMe(token: string): Promise<AsanaMe> {
  const me = await asanaRequest<{ gid?: string; name?: string; email?: string }>(
    token,
    "GET",
    "/users/me?opt_fields=name,email",
  );
  if (!me?.gid || !me?.name) throw new AsanaApiError(401, "Asana token rejected (401). Check your personal access token and connect again.");
  return { gid: String(me.gid), name: me.name, email: me.email || undefined };
}

export type AsanaWorkspace = { gid: string; name: string };

/** List the workspaces the user can see. Empty gids are dropped. */
export async function listAsanaWorkspaces(token: string): Promise<AsanaWorkspace[]> {
  const list = await asanaRequest<{ gid?: string | number; name?: string }[]>(token, "GET", "/workspaces");
  return (Array.isArray(list) ? list : [])
    .filter((w) => w && w.gid !== undefined && w.gid !== null)
    .map((w) => ({ gid: String(w.gid).trim(), name: w.name || "" }))
    .filter((w) => w.gid !== "");
}

/** Create a private project in a workspace. */
export async function createAsanaProject(
  token: string,
  opts: { name: string; workspace: string },
): Promise<{ gid: string; name: string }> {
  const project = await asanaRequest<{ gid?: string; name?: string }>(token, "POST", "/projects", {
    name: opts.name,
    workspace: opts.workspace,
    public: false,
  });
  if (!project?.gid) throw new AsanaApiError(502, "Asana did not return a new project.");
  return { gid: String(project.gid), name: project.name || opts.name };
}

/** Create a section in a project. */
export async function createAsanaSection(
  token: string,
  opts: { name: string; project: string },
): Promise<{ gid: string; name: string }> {
  const section = await asanaRequest<{ gid?: string; name?: string }>(token, "POST", "/sections", {
    name: opts.name,
    project: opts.project,
  });
  if (!section?.gid) throw new AsanaApiError(502, "Asana did not return a new section.");
  return { gid: String(section.gid), name: section.name || opts.name };
}

/**
 * Create a task in a project. Asana needs the `projects` array; `memberships` alone is rejected.
 * No assignee is set.
 */
export async function createAsanaTask(
  token: string,
  task: { name: string; notes: string; dueOn?: string; project: string },
): Promise<{ gid: string; name: string }> {
  const data: Record<string, unknown> = {
    name: task.name,
    notes: task.notes,
    projects: [task.project],
  };
  if (task.dueOn) data.due_on = task.dueOn;
  const created = await asanaRequest<{ gid?: string; name?: string }>(token, "POST", "/tasks", data);
  if (!created?.gid) throw new AsanaApiError(502, "Asana did not return a new task.");
  return { gid: String(created.gid), name: created.name || task.name };
}

/** Put an existing task in a section. Asana replies with {"data": {}}. */
export async function addAsanaTaskToSection(token: string, sectionGid: string, taskGid: string): Promise<void> {
  await asanaRequest<Record<string, unknown>>(
    token,
    "POST",
    `/sections/${encodeURIComponent(sectionGid)}/addTask`,
    { task: taskGid },
  );
}
