import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildJiraDescription,
  buildJiraIssuePayload,
  jiraAuthHeader,
  jiraDueDate,
  jiraIssueUrl,
  jiraLabels,
  jiraProjectUrl,
  normalizeJiraSiteUrl,
  pickJiraTaskIssueType,
  DEFAULT_JIRA_LABELS,
  type AdfNode,
} from "./jiraMapping";
import { exportWorkspaceToJira } from "./jiraExport";
import {
  createJiraIssue,
  getJiraMyself,
  JiraApiError,
  jiraStep,
  listJiraProjects,
} from "./jiraApi";
import type { Task, Workspace } from "./types";

function task(overrides: Partial<Task> & { id: string; name: string }): Task {
  return {
    wbs: "",
    phase: "",
    assignee: "",
    start: "",
    finish: "",
    duration: 1,
    dependencies: [],
    progress: 0,
    ...overrides,
  };
}

function ws(tasks: Task[], name = "Test project"): Pick<Workspace, "name" | "tasks"> {
  return { name, tasks };
}

const CFG = { siteUrl: "https://clearpath-project-solutions.atlassian.net", email: "me@example.com", token: "tok_1" };

function mockFetch(handler: (callIndex: number) => { status?: number; body: unknown }) {
  const original = globalThis.fetch;
  const calls: { url: string; init: RequestInit }[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    calls.push({ url, init: init || {} });
    const reply = handler(calls.length);
    return new Response(JSON.stringify(reply.body), {
      status: reply.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

function paragraphTexts(nodes: AdfNode[] | undefined): string[] {
  return (nodes || [])
    .filter((n) => n.type === "paragraph")
    .map((n) => (n.content || []).map((c) => c.text || "").join(""));
}

test("Jira site URL must be https and end with .atlassian.net; a trailing slash is trimmed", () => {
  const ok = normalizeJiraSiteUrl("https://clearpath-project-solutions.atlassian.net/");
  assert.deepEqual(ok, {
    ok: true,
    siteUrl: "https://clearpath-project-solutions.atlassian.net",
    host: "clearpath-project-solutions.atlassian.net",
  });
  const noSlash = normalizeJiraSiteUrl("  https://Team.Example.atlassian.net  ");
  assert.deepEqual(noSlash, { ok: true, siteUrl: "https://team.example.atlassian.net", host: "team.example.atlassian.net" });

  for (const bad of [
    "",
    "http://team.atlassian.net",
    "https://team.example.com",
    "https://atlassian.net",
    "https://evilatlassian.net",
    "https://team.atlassian.net/jira",
    "https://team.atlassian.net?x=1",
    "https://user:pass@team.atlassian.net",
    "not a url",
  ]) {
    const result = normalizeJiraSiteUrl(bad);
    assert.equal(result.ok, false, `expected ${JSON.stringify(bad)} to be rejected`);
    if (!result.ok) assert.ok(result.error.length > 10);
  }
});

test("Jira Basic auth header is base64 of email:apiToken", () => {
  const header = jiraAuthHeader("me@example.com", "secret-token");
  assert.equal(header, `Basic ${Buffer.from("me@example.com:secret-token", "utf8").toString("base64")}`);
  assert.equal(header, "Basic bWVAZXhhbXBsZS5jb206c2VjcmV0LXRva2Vu");
});

test("Jira description is an ADF document with one paragraph per field and a bullet list for subtasks", () => {
  const doc = buildJiraDescription(
    task({
      id: "t1",
      name: "Build the portal",
      phase: "Build",
      assignee: "Ana Gomez",
      duration: 5,
      start: "2026-02-02",
      finish: "2026-02-06",
      notes: "Use the approved layout.",
      deliverable: "Portal v1",
      priority: "high",
      subtasks: ["Set up the database", "Build the login page"],
    }),
  );
  assert.equal(doc.type, "doc");
  assert.equal(doc.version, 1);
  assert.deepEqual(
    doc.content.map((n) => n.type),
    ["paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "paragraph", "bulletList"],
  );
  assert.deepEqual(paragraphTexts(doc.content), [
    "Owner: Ana Gomez",
    "Duration: 5 days",
    "Start: 2026-02-02",
    "Finish: 2026-02-06",
    "Deliverable: Portal v1",
    "Priority: High",
    "Notes: Use the approved layout.",
    "Subtasks:",
  ]);
  const bullets = doc.content.find((n) => n.type === "bulletList");
  assert.ok(bullets);
  assert.deepEqual(
    (bullets.content || []).map((item) => paragraphTexts(item.content)[0]),
    ["Set up the database", "Build the login page"],
  );
  assert.equal(doc.content.every((n) => n.type === "paragraph" || (n.type === "bulletList" && n.content?.length)), true);
});

test("Jira description skips empty fields and has no bullet list without subtasks", () => {
  const doc = buildJiraDescription(task({ id: "t1", name: "Milestone check", duration: 0 }));
  assert.deepEqual(doc.content.map((n) => n.type), ["paragraph"]);
  assert.deepEqual(paragraphTexts(doc.content), ["Duration: 0 days"]);
});

test("Jira description uses the selected language labels", () => {
  const labels = {
    ...DEFAULT_JIRA_LABELS,
    owner: "Responsable",
    duration: "Duración",
    days: "días",
    priority: "Prioridad",
    low: "Baja",
  };
  const doc = buildJiraDescription(
    task({ id: "t1", name: "Tarea", assignee: "Luis", duration: 2, priority: "low" }),
    labels,
  );
  assert.deepEqual(paragraphTexts(doc.content), ["Responsable: Luis", "Duración: 2 días", "Prioridad: Baja"]);
});

test("Jira labels: clearpath, phase-<lowercased phase with hyphens>, and priority word", () => {
  assert.deepEqual(jiraLabels(task({ id: "t1", name: "A", phase: "Design", priority: "high" })), [
    "clearpath",
    "phase-design",
    "high",
  ]);
  assert.deepEqual(jiraLabels(task({ id: "t2", name: "B", phase: "Quality Check" })), [
    "clearpath",
    "phase-quality-check",
  ]);
  const critical = { ...task({ id: "t3", name: "C" }), priority: "critical" } as unknown as Task;
  assert.deepEqual(jiraLabels(critical), ["clearpath", "critical"]);
  assert.deepEqual(jiraLabels(task({ id: "t4", name: "D" })), ["clearpath"]);
});

test("Jira duedate comes from the task finish date (YYYY-MM-DD) and is omitted when there is none", () => {
  assert.equal(jiraDueDate(task({ id: "t1", name: "A", finish: "2026-02-06" })), "2026-02-06");
  assert.equal(jiraDueDate(task({ id: "t1", name: "A", finish: "2026-02-06T10:00:00Z" })), "2026-02-06");
  assert.equal(jiraDueDate(task({ id: "t1", name: "A" })), undefined);

  const withDue = buildJiraIssuePayload(
    task({ id: "t1", name: "A", phase: "Build", finish: "2026-02-06", priority: "medium", duration: 2 }),
    "KAN",
  ).fields;
  assert.equal(withDue.duedate, "2026-02-06");
  assert.equal("duedate" in buildJiraIssuePayload(task({ id: "t2", name: "B" }), "KAN").fields, false);
});

test("Jira issue payload has the exact fields shape and no assignee", () => {
  const payload = buildJiraIssuePayload(
    task({
      id: "t1",
      name: "Kickoff",
      phase: "Design",
      assignee: "Ana",
      duration: 1,
      start: "2026-01-05",
      finish: "2026-01-09",
      priority: "high",
      subtasks: ["One"],
    }),
    "KAN",
  );
  assert.deepEqual(payload.fields, {
    project: { key: "KAN" },
    summary: "Kickoff",
    description: buildJiraDescription(
      task({
        id: "t1",
        name: "Kickoff",
        phase: "Design",
        assignee: "Ana",
        duration: 1,
        start: "2026-01-05",
        finish: "2026-01-09",
        priority: "high",
        subtasks: ["One"],
      }),
    ),
    issuetype: { name: "Task" },
    labels: ["clearpath", "phase-design", "high"],
    duedate: "2026-01-09",
  });
  assert.equal("assignee" in payload.fields, false);
  assert.deepEqual(payload.fields.project, { key: "KAN" });
});

test("Jira picks the Task issue type from the project issue types", () => {
  assert.equal(pickJiraTaskIssueType([{ name: "Bug" }, { name: "Task" }, { name: "Story" }]), "Task");
  assert.equal(pickJiraTaskIssueType([{ name: "Task" }, { name: "task" }]), "Task");
  assert.equal(pickJiraTaskIssueType([{ name: "Bug" }, { name: "task" }]), "task");
  assert.equal(pickJiraTaskIssueType([{ name: "Bug" }, { name: "Story" }]), null);
  assert.equal(pickJiraTaskIssueType([]), null);
  assert.equal(pickJiraTaskIssueType(undefined), null);
});

test("Jira request sends the Basic auth header, Accept and Content-Type, and the project and issue endpoints", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { accountId: "acc-1", displayName: "ClearPath Solutions", emailAddress: "me@example.com" } };
    if (call === 2) return { body: { values: [{ key: "KAN", name: "Kanban" }, { key: "", name: "Bad" }] } };
    if (call === 3) return { status: 201, body: { id: "10001", key: "KAN-7" } };
    return { body: { values: [] } };
  });
  try {
    const me = await getJiraMyself(CFG);
    assert.deepEqual(me, { accountId: "acc-1", displayName: "ClearPath Solutions", email: "me@example.com" });
    assert.equal(mocks.calls[0].url, "https://clearpath-project-solutions.atlassian.net/rest/api/3/myself");
    assert.equal(mocks.calls[0].init.method, "GET");

    const projects = await listJiraProjects(CFG);
    assert.deepEqual(projects, [{ key: "KAN", name: "Kanban" }]);
    assert.equal(mocks.calls[1].url, "https://clearpath-project-solutions.atlassian.net/rest/api/3/project/search");

    const created = await createJiraIssue(CFG, { project: { key: "KAN" }, summary: "Hi" });
    assert.deepEqual(created, { id: "10001", key: "KAN-7" });
    assert.equal(mocks.calls[2].url, "https://clearpath-project-solutions.atlassian.net/rest/api/3/issue");
    assert.equal(mocks.calls[2].init.method, "POST");
    assert.deepEqual(JSON.parse(String(mocks.calls[2].init.body)), {
      fields: { project: { key: "KAN" }, summary: "Hi" },
    });

    for (const call of mocks.calls) {
      const headers = call.init.headers as Record<string, string>;
      assert.equal(headers.Authorization, jiraAuthHeader(CFG.email, CFG.token));
      assert.equal(headers.Accept, "application/json");
      assert.equal(headers["Content-Type"], "application/json");
    }
  } finally {
    mocks.restore();
  }
});

test("Jira export looks up the Task issue type once, then creates issues in plan order", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { key: "KAN", name: "Kanban", issueTypes: [{ name: "Epic" }, { name: "Task" }, { name: "Bug" }] } };
    if (call === 2) return { status: 201, body: { id: "1", key: "KAN-1" } };
    if (call === 3) return { status: 201, body: { id: "2", key: "KAN-2" } };
    return { status: 201, body: { id: "3", key: "KAN-3" } };
  });
  try {
    const result = await exportWorkspaceToJira(
      CFG,
      {
        ...ws([
          task({ id: "t1", name: "Kickoff", phase: "Design", finish: "2026-01-09", duration: 1, priority: "high" }),
          task({ id: "t2", name: "Build", phase: "Build", duration: 3 }),
          task({ id: "t3", name: "Launch", phase: "Deploy", duration: 1 }),
        ]),
      } as Workspace,
      "KAN",
      DEFAULT_JIRA_LABELS,
    );
    assert.equal(mocks.calls.length, 4);
    assert.equal(mocks.calls[0].url, "https://clearpath-project-solutions.atlassian.net/rest/api/3/project/KAN");
    assert.equal(mocks.calls[0].init.method, "GET");
    assert.equal(result.projectKey, "KAN");
    assert.equal(result.projectUrl, "https://clearpath-project-solutions.atlassian.net/jira/software/projects/KAN/boards");
    assert.equal(jiraProjectUrl(CFG.siteUrl, "KAN"), result.projectUrl);
    assert.deepEqual(result.issueKeys, ["KAN-1", "KAN-2", "KAN-3"]);
    assert.equal(result.firstIssueKey, "KAN-1");
    assert.equal(result.firstIssueUrl, "https://clearpath-project-solutions.atlassian.net/browse/KAN-1");
    assert.equal(jiraIssueUrl(CFG.siteUrl, "KAN-1"), result.firstIssueUrl);
    assert.equal(result.issues, 3);

    for (let i = 1; i <= 3; i++) {
      assert.equal(mocks.calls[i].url, "https://clearpath-project-solutions.atlassian.net/rest/api/3/issue");
      assert.equal(mocks.calls[i].init.method, "POST");
      const body = JSON.parse(String(mocks.calls[i].init.body)) as { fields: Record<string, unknown> };
      assert.deepEqual(body.fields.project, { key: "KAN" });
      assert.deepEqual(body.fields.issuetype, { name: "Task" });
      assert.equal(body.fields.description && (body.fields.description as { type: string }).type, "doc");
    }
    const second = JSON.parse(String(mocks.calls[2].init.body)) as { fields: Record<string, unknown> };
    assert.equal(second.fields.summary, "Build");
    assert.deepEqual(second.fields.labels, ["clearpath", "phase-build"]);
    assert.equal("duedate" in second.fields, false);
  } finally {
    mocks.restore();
  }
});

test("Jira export fails with a clear message naming the available issue types when there is no Task type", async () => {
  const mocks = mockFetch(() => ({
    body: { key: "KAN", name: "Kanban", issueTypes: [{ name: "Epic" }, { name: "Bug" }] },
  }));
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToJira(
          CFG,
          { ...ws([task({ id: "t1", name: "Kickoff" })]) } as Workspace,
          "KAN",
          DEFAULT_JIRA_LABELS,
        ),
      (e: unknown) =>
        e instanceof JiraApiError &&
        e.status === 400 &&
        e.step === "issue type" &&
        /issue type step/.test(e.message) &&
        /no "Task" issue type/.test(e.message) &&
        /Epic, Bug/.test(e.message),
    );
    // No issue is created when the issue type is missing.
    assert.equal(mocks.calls.length, 1);
  } finally {
    mocks.restore();
  }
});

test("Jira export names the issue step and passes Jira's own field error text through", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { key: "KAN", name: "Kanban", issueTypes: [{ name: "Task" }] } };
    if (call === 2) return { status: 201, body: { id: "1", key: "KAN-1" } };
    return {
      status: 400,
      body: { errorMessages: ["Issue creation failed"], errors: { duedate: "Date value is not valid" } },
    };
  });
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToJira(
          CFG,
          {
            ...ws([
              task({ id: "t1", name: "Kickoff", finish: "2026-01-09" }),
              task({ id: "t2", name: "Bad date", finish: "2026-01-09" }),
            ]),
          } as Workspace,
          "KAN",
          DEFAULT_JIRA_LABELS,
        ),
      (e: unknown) =>
        e instanceof JiraApiError &&
        e.status === 400 &&
        e.step === "issue" &&
        /issue step/.test(e.message) &&
        /Issue creation failed/.test(e.message) &&
        /duedate: Date value is not valid/.test(e.message),
    );
    assert.equal(mocks.calls.length, 3);
  } finally {
    mocks.restore();
  }
});

test("Jira steps behind myself and projects pass Jira's message through and name the step", async () => {
  const projectsFail = mockFetch(() => ({
    status: 403,
    body: { errorMessages: ["You do not have permission to view this project list"] },
  }));
  try {
    await assert.rejects(
      () => jiraStep("projects", () => listJiraProjects(CFG), "Jira projects"),
      (e: unknown) =>
        e instanceof JiraApiError &&
        e.status === 403 &&
        e.step === "projects" &&
        /projects step/.test(e.message) &&
        /You do not have permission/.test(e.message),
    );
  } finally {
    projectsFail.restore();
  }

  const myselfFail = mockFetch(() => ({ status: 401, body: { errorMessages: ["User does not exist"] } }));
  try {
    await assert.rejects(
      () => jiraStep("myself", () => getJiraMyself(CFG), "Jira connect"),
      (e: unknown) =>
        e instanceof JiraApiError &&
        e.status === 401 &&
        e.step === "myself" &&
        /myself step/.test(e.message) &&
        /rejected the email or API token/i.test(e.message),
    );
  } finally {
    myselfFail.restore();
  }
});
