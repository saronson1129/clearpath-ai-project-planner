/**
 * Small Jira Cloud REST API v3 client. Runs only on the server.
 * Auth is Basic: base64(email:apiToken). The connection details come from the token store.
 */
import { jiraAuthHeader } from "./jiraMapping";

export class JiraApiError extends Error {
  status: number;
  /** Name of the failing step (myself, projects, issue type, issue). */
  step?: string;
  constructor(status: number, message: string, step?: string) {
    super(message);
    this.name = "JiraApiError";
    this.status = status;
    this.step = step;
  }
}

export type JiraConfig = {
  siteUrl: string;
  email: string;
  token: string;
};

type JiraReply = {
  errorMessages?: unknown;
  errors?: unknown;
  message?: unknown;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function baseUrl(siteUrl: string): string {
  return siteUrl.trim().replace(/\/+$/, "");
}

/** Jira's own error text: errorMessages, then field errors, then message, then the raw body. */
function jiraErrorDetail(parsed: (Record<string, unknown> & JiraReply) | null, text: string, statusText: string): string {
  const parts: string[] = [];
  if (parsed) {
    if (Array.isArray(parsed.errorMessages)) {
      for (const m of parsed.errorMessages) {
        if (typeof m === "string" && m.trim()) parts.push(m.trim());
      }
    }
    if (parsed.errors && typeof parsed.errors === "object" && !Array.isArray(parsed.errors)) {
      for (const [field, msg] of Object.entries(parsed.errors as Record<string, unknown>)) {
        if (typeof msg === "string" && msg.trim()) parts.push(`${field}: ${msg.trim()}`);
      }
    }
    if (parts.length === 0 && typeof parsed.message === "string" && parsed.message.trim()) {
      parts.push(parsed.message.trim());
    }
  }
  if (parts.length === 0) parts.push(text.slice(0, 200) || statusText || "Unknown error");
  return parts.join("; ");
}

async function jiraRequest<T>(
  cfg: JiraConfig,
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
): Promise<T> {
  if (!cfg.token) throw new JiraApiError(401, "Jira is not connected.");
  const init: RequestInit = {
    method,
    headers: {
      Authorization: jiraAuthHeader(cfg.email, cfg.token),
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    cache: "no-store",
  };
  if (body !== undefined) init.body = JSON.stringify(body);

  // Short retry for a rate limit reply (429). Other replies are not retried,
  // so a create call is never sent twice after a server error.
  let res: Response | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      res = await fetch(`${baseUrl(cfg.siteUrl)}${path}`, init);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      throw new JiraApiError(502, `Could not reach Jira: ${detail}`);
    }
    if (res.status === 429 && attempt < 2) {
      await sleep(500 * (attempt + 1));
      continue;
    }
    break;
  }
  if (!res) throw new JiraApiError(502, "Jira API request failed.");

  const text = await res.text();
  let parsed: (Record<string, unknown> & JiraReply) | null = null;
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown> & JiraReply) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new JiraApiError(401, "Jira rejected the email or API token (401). Check the email and API token and connect again.");
    }
    throw new JiraApiError(res.status, `Jira API error (${res.status}): ${jiraErrorDetail(parsed, text, res.statusText)}`);
  }
  if (!parsed) throw new JiraApiError(502, "Jira returned an unexpected reply.");
  return parsed as T;
}

/**
 * Run one Jira step and add the step name to any error, so a failure is easy to read.
 * The Jira error text stays in the message.
 */
export async function jiraStep<T>(name: string, fn: () => Promise<T>, prefix = "Jira export"): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof JiraApiError && e.step) throw e;
    const status = e instanceof JiraApiError ? e.status : 502;
    const detail = e instanceof Error ? e.message : String(e);
    throw new JiraApiError(status, `${prefix} failed at the ${name} step: ${detail}`, name);
  }
}

export type JiraMe = { accountId: string; displayName: string; email?: string };

/** Check the site URL, email and API token, and get the Jira user behind them. */
export async function getJiraMyself(cfg: JiraConfig): Promise<JiraMe> {
  const me = await jiraRequest<{ accountId?: string; displayName?: string; emailAddress?: string }>(
    cfg,
    "GET",
    "/rest/api/3/myself",
  );
  if (!me?.accountId || !me?.displayName) {
    throw new JiraApiError(401, "Jira rejected the email or API token (401). Check the email and API token and connect again.");
  }
  return { accountId: String(me.accountId), displayName: String(me.displayName), email: me.emailAddress || undefined };
}

export type JiraProjectSummary = { key: string; name: string };

/** List the projects the user can see (first page of the Jira project search). */
export async function listJiraProjects(cfg: JiraConfig): Promise<JiraProjectSummary[]> {
  const reply = await jiraRequest<{ values?: unknown }>(cfg, "GET", "/rest/api/3/project/search");
  const values = Array.isArray(reply?.values) ? reply.values : [];
  const projects: JiraProjectSummary[] = [];
  for (const entry of values) {
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as { key?: unknown; name?: unknown };
    const key = clean(obj.key);
    if (key) projects.push({ key, name: clean(obj.name) });
  }
  return projects;
}

export type JiraProjectDetail = { key: string; name: string; issueTypes: { name: string }[] };

/** Get one project with its issue types. */
export async function getJiraProject(cfg: JiraConfig, projectKey: string): Promise<JiraProjectDetail> {
  const reply = await jiraRequest<{ key?: unknown; name?: unknown; issueTypes?: unknown }>(
    cfg,
    "GET",
    `/rest/api/3/project/${encodeURIComponent(projectKey)}`,
  );
  const issueTypes: { name: string }[] = [];
  if (Array.isArray(reply?.issueTypes)) {
    for (const entry of reply.issueTypes) {
      if (!entry || typeof entry !== "object") continue;
      const name = clean((entry as { name?: unknown }).name);
      if (name) issueTypes.push({ name });
    }
  }
  return { key: clean(reply?.key) || projectKey, name: clean(reply?.name), issueTypes };
}

export type JiraCreatedIssue = { id: string; key: string };

/** Create one issue. The payload is {"fields": ...}. */
export async function createJiraIssue(cfg: JiraConfig, fields: Record<string, unknown>): Promise<JiraCreatedIssue> {
  const reply = await jiraRequest<{ id?: unknown; key?: unknown }>(cfg, "POST", "/rest/api/3/issue", { fields });
  if (!reply?.key) throw new JiraApiError(502, "Jira did not return the new issue key.");
  return { id: clean(reply.id) ? String(reply.id) : "", key: String(reply.key) };
}
