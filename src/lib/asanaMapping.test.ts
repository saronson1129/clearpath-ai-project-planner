import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAsanaProject, DEFAULT_ASANA_LABELS, asanaTaskNotes } from "./asanaMapping";
import { asanaProjectUrl, exportWorkspaceToAsana } from "./asanaExport";
import {
  addAsanaTaskToSection,
  AsanaApiError,
  createAsanaProject,
  createAsanaTask,
  getAsanaMe,
  listAsanaWorkspaces,
} from "./asanaApi";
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

test("Asana sections follow the plan phases in first-appearance order and tasks keep task order", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation", wbs: "1" }),
    task({ id: "t2", name: "Design screens", phase: "Design", wbs: "2" }),
    task({ id: "t3", name: "Design review", phase: "Design", wbs: "3" }),
    task({ id: "t4", name: "Go live", phase: "Deploy", wbs: "4" }),
  ]);
  const draft = buildAsanaProject(plan);
  assert.equal(draft.name, "Test project");
  assert.deepEqual(draft.sections, ["Initiation", "Design", "Deploy"]);
  assert.deepEqual(draft.tasks.map((t) => t.taskId), ["t1", "t2", "t3", "t4"]);
  assert.deepEqual(draft.tasks.map((t) => t.section), ["Initiation", "Design", "Design", "Deploy"]);
});

test("Asana adds a General section for tasks with no phase when other tasks have phases", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation" }),
    task({ id: "t2", name: "Misc work", phase: "" }),
    task({ id: "t3", name: "Even more work" }),
  ]);
  const draft = buildAsanaProject(plan);
  assert.deepEqual(draft.sections, ["Initiation", DEFAULT_ASANA_LABELS.general]);
  assert.deepEqual(draft.tasks.map((t) => [t.taskId, t.section]), [
    ["t1", "Initiation"],
    ["t2", "General"],
    ["t3", "General"],
  ]);
});

test("Asana uses To Do, In Progress and Done when no task has a phase", () => {
  const plan = ws([
    task({ id: "t1", name: "Not started", progress: 0 }),
    task({ id: "t2", name: "Half done", progress: 50 }),
    task({ id: "t3", name: "Finished", progress: 100 }),
    task({ id: "t4", name: "Also not started", progress: 0 }),
  ]);
  const draft = buildAsanaProject(plan);
  assert.deepEqual(draft.sections, ["To Do", "In Progress", "Done"]);
  assert.deepEqual(draft.tasks.map((t) => [t.name, t.section]), [
    ["Not started", "To Do"],
    ["Half done", "In Progress"],
    ["Finished", "Done"],
    ["Also not started", "To Do"],
  ]);
});

test("Asana task has notes with owner, dates, priority and subtasks, due_on from finish, and no assignee", () => {
  const plan = ws([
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
    task({ id: "t2", name: "Milestone check", phase: "Build", duration: 0 }),
  ]);
  const draft = buildAsanaProject(plan);
  const [full, bare] = draft.tasks;
  assert.equal(full.name, "Build the portal");
  assert.equal(full.dueOn, "2026-02-06");
  assert.deepEqual(full.notes.split("\n"), [
    "Owner: Ana Gomez",
    "Duration: 5 days",
    "Start: 2026-02-02",
    "Finish: 2026-02-06",
    "Deliverable: Portal v1",
    "Priority: High",
    "Notes: Use the approved layout.",
    "",
    "Subtasks:",
    "- [ ] Set up the database",
    "- [ ] Build the login page",
  ]);
  // The draft has no assignee field at all.
  assert.equal("assignee" in full, false);
  assert.equal("gid" in full, false);

  // A task with no finish date has no due day and no priority line.
  assert.equal(bare.dueOn, undefined);
  assert.equal(bare.notes, "Duration: 0 days");
  assert.equal(asanaTaskNotes(task({ id: "t3", name: "Plain", finish: "2026-03-04" })).includes("Finish: 2026-03-04"), true);
});

test("Asana draft accepts another language label set for sections, notes and priority", () => {
  const plan = ws([
    task({
      id: "t1",
      name: "Tarea",
      phase: "Diseño",
      assignee: "Luis",
      duration: 2,
      start: "2026-03-02",
      finish: "2026-03-03",
      priority: "low",
    }),
  ]);
  const labels = {
    ...DEFAULT_ASANA_LABELS,
    owner: "Responsable",
    duration: "Duración",
    days: "días",
    start: "Inicio",
    finish: "Fin",
    priority: "Prioridad",
    low: "Baja",
  };
  const draft = buildAsanaProject(plan, labels);
  assert.deepEqual(draft.sections, ["Diseño"]);
  const lines = draft.tasks[0].notes.split("\n");
  assert.equal(lines[0], "Responsable: Luis");
  assert.equal(lines[1], "Duración: 2 días");
  assert.ok(lines.includes("Prioridad: Baja"));
});

test("Asana draft handles a plan with no tasks and an empty name", () => {
  const draft = buildAsanaProject(ws([], ""));
  assert.equal(draft.name, "ClearPath project");
  assert.deepEqual(draft.sections, ["To Do", "In Progress", "Done"]);
  assert.deepEqual(draft.tasks, []);
});

test("Asana request shapes: me, workspaces, project and task payloads", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1200", name: "ClearPath Solutions", email: "a@b.c" } } };
    if (call === 2) return { body: { data: [{ gid: "1917", name: "ClearPath" }, { gid: "", name: "Bad" }] } };
    if (call === 3) return { body: { data: { gid: "3000", name: "Plan" } } };
    if (call === 4) return { body: { data: { gid: "4000", name: "Kickoff" } } };
    return { body: { data: {} } };
  });
  try {
    const me = await getAsanaMe("pat_1");
    assert.deepEqual(me, { gid: "1200", name: "ClearPath Solutions", email: "a@b.c" });
    assert.equal(mocks.calls[0].url, "https://app.asana.com/api/1.0/users/me?opt_fields=name,email");
    assert.equal(mocks.calls[0].init.method, "GET");

    const workspaces = await listAsanaWorkspaces("pat_1");
    assert.deepEqual(workspaces, [{ gid: "1917", name: "ClearPath" }]);
    assert.equal(mocks.calls[1].url, "https://app.asana.com/api/1.0/workspaces");

    const project = await createAsanaProject("pat_1", { name: "Plan", workspace: "1917" });
    assert.equal(project.gid, "3000");
    assert.equal(mocks.calls[2].url, "https://app.asana.com/api/1.0/projects");
    assert.equal(mocks.calls[2].init.method, "POST");
    assert.deepEqual(JSON.parse(String(mocks.calls[2].init.body)), {
      data: { name: "Plan", workspace: "1917", public: false },
    });

    await createAsanaTask("pat_1", {
      name: "Kickoff",
      notes: "Duration: 1 days",
      dueOn: "2026-02-06",
      project: "3000",
    });
    assert.equal(mocks.calls[3].url, "https://app.asana.com/api/1.0/tasks");
    const taskBody = JSON.parse(String(mocks.calls[3].init.body)) as { data: Record<string, unknown> };
    assert.deepEqual(taskBody, {
      data: {
        name: "Kickoff",
        notes: "Duration: 1 days",
        projects: ["3000"],
        due_on: "2026-02-06",
      },
    });
    assert.equal("memberships" in taskBody.data, false);
    assert.equal("assignee" in taskBody.data, false);

    await addAsanaTaskToSection("pat_1", "5000", "4000");
    assert.equal(mocks.calls[4].url, "https://app.asana.com/api/1.0/sections/5000/addTask");
    assert.equal(mocks.calls[4].init.method, "POST");
    assert.deepEqual(JSON.parse(String(mocks.calls[4].init.body)), { data: { task: "4000" } });

    for (const call of mocks.calls) {
      const headers = call.init.headers as Record<string, string>;
      assert.equal(headers.Authorization, "Bearer pat_1");
      assert.equal(headers.Accept, "application/json");
      assert.equal(headers["Content-Type"], "application/json");
    }
  } finally {
    mocks.restore();
  }
});

test("Asana task request omits due_on when there is no finish date", async () => {
  const mocks = mockFetch(() => ({ body: { data: { gid: "4000", name: "Task" } } }));
  try {
    await createAsanaTask("pat_1", { name: "Task", notes: "n", project: "3000" });
    const body = JSON.parse(String(mocks.calls[0].init.body)) as { data: Record<string, unknown> };
    assert.equal("due_on" in body.data, false);
    assert.equal("memberships" in body.data, false);
    assert.deepEqual(body.data.projects, ["3000"]);
  } finally {
    mocks.restore();
  }
});

test("Asana export creates project, sections and tasks, then adds each task to its section", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
    if (call === 2) return { body: { data: [{ gid: "1917", name: "ClearPath" }] } };
    if (call === 3) return { body: { data: { gid: "3000", name: "Test project" } } };
    if (call === 4) return { body: { data: { gid: "5001", name: "Initiation" } } };
    if (call === 5) return { body: { data: { gid: "5002", name: "Build" } } };
    if (call === 6) return { body: { data: { gid: "4001", name: "Kickoff" } } };
    if (call === 7) return { body: { data: {} } };
    if (call === 8) return { body: { data: { gid: "4002", name: "Code" } } };
    return { body: { data: {} } };
  });
  try {
    const result = await exportWorkspaceToAsana(
      "pat_1",
      {
        ...ws([
          task({ id: "t1", name: "Kickoff", phase: "Initiation", finish: "2026-01-09", duration: 1 }),
          task({ id: "t2", name: "Code", phase: "Build", duration: 3 }),
        ]),
      } as Workspace,
      DEFAULT_ASANA_LABELS,
    );
    assert.equal(result.projectGid, "3000");
    assert.equal(result.projectUrl, "https://app.asana.com/0/3000");
    assert.equal(asanaProjectUrl("3000"), "https://app.asana.com/0/3000");
    assert.equal(result.sections, 2);
    assert.equal(result.tasks, 2);
    assert.equal(mocks.calls.length, 9);

    // Sections are created in phase order.
    const sectionCall = JSON.parse(String(mocks.calls[3].init.body)) as { data: Record<string, unknown> };
    assert.deepEqual(sectionCall, { data: { name: "Initiation", project: "3000" } });
    const secondSection = JSON.parse(String(mocks.calls[4].init.body)) as { data: Record<string, unknown> };
    assert.deepEqual(secondSection, { data: { name: "Build", project: "3000" } });

    // Task 1 is created with projects: [project gid], then added to its section with addTask.
    assert.equal(mocks.calls[5].url, "https://app.asana.com/api/1.0/tasks");
    const taskCall = JSON.parse(String(mocks.calls[5].init.body)) as { data: Record<string, unknown> };
    assert.deepEqual(taskCall, {
      data: {
        name: "Kickoff",
        notes: "Duration: 1 days\nFinish: 2026-01-09",
        projects: ["3000"],
        due_on: "2026-01-09",
      },
    });
    assert.equal("memberships" in taskCall.data, false);
    assert.equal(mocks.calls[6].url, "https://app.asana.com/api/1.0/sections/5001/addTask");
    assert.deepEqual(JSON.parse(String(mocks.calls[6].init.body)), { data: { task: "4001" } });

    // Task 2 has no finish date, so due_on is not sent. It goes in the Build section.
    const secondTask = JSON.parse(String(mocks.calls[7].init.body)) as { data: Record<string, unknown> };
    assert.deepEqual(secondTask, {
      data: { name: "Code", notes: "Duration: 3 days", projects: ["3000"] },
    });
    assert.equal(mocks.calls[8].url, "https://app.asana.com/api/1.0/sections/5002/addTask");
    assert.deepEqual(JSON.parse(String(mocks.calls[8].init.body)), { data: { task: "4002" } });
  } finally {
    mocks.restore();
  }
});

test("Asana export fails at the task step when task creation is rejected", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
    if (call === 2) return { body: { data: [{ gid: "1917", name: "ClearPath" }] } };
    if (call === 3) return { body: { data: { gid: "3000", name: "Test project" } } };
    if (call === 4) return { body: { data: { gid: "5001", name: "Initiation" } } };
    return { status: 400, body: { errors: [{ message: "You should specify one of workspace, parent, projects" }] } };
  });
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToAsana(
          "pat_1",
          { ...ws([task({ id: "t1", name: "Kickoff", phase: "Initiation" })]) } as Workspace,
          DEFAULT_ASANA_LABELS,
        ),
      (e: unknown) => e instanceof AsanaApiError && e.step === "task" && /task step/.test(e.message),
    );
    // No addTask call happens when task creation fails.
    assert.equal(mocks.calls.length, 5);
  } finally {
    mocks.restore();
  }
});

test("Asana export fails clearly at the workspace step when the user has no workspace", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
    return { body: { data: [] } };
  });
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToAsana(
          "pat_1",
          { ...ws([task({ id: "t1", name: "Kickoff", phase: "Initiation" })]) } as Workspace,
          DEFAULT_ASANA_LABELS,
        ),
      (e: unknown) =>
        e instanceof AsanaApiError && e.step === "workspace" && /workspace step/.test(e.message) && /no asana workspace/i.test(e.message),
    );
    // No project is created when there is no workspace.
    assert.equal(mocks.calls.length, 2);
  } finally {
    mocks.restore();
  }
});

test("Asana export names the section step when addTask fails", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
    if (call === 2) return { body: { data: [{ gid: "1917", name: "ClearPath" }] } };
    if (call === 3) return { body: { data: { gid: "3000", name: "Test project" } } };
    if (call === 4) return { body: { data: { gid: "5001", name: "Initiation" } } };
    if (call === 5) return { body: { data: { gid: "4001", name: "Kickoff" } } };
    return { status: 400, body: { errors: [{ message: "section: Not found" }] } };
  });
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToAsana(
          "pat_1",
          { ...ws([task({ id: "t1", name: "Kickoff", phase: "Initiation" })]) } as Workspace,
          DEFAULT_ASANA_LABELS,
        ),
      (e: unknown) =>
        e instanceof AsanaApiError && e.step === "section" && /section step/.test(e.message) && /Not found/.test(e.message),
    );
    assert.equal(mocks.calls[5].url, "https://app.asana.com/api/1.0/sections/5001/addTask");
  } finally {
    mocks.restore();
  }
});

test("Asana export names the failing step (section) in the error text", async () => {
  const mocks = mockFetch((call) => {
    if (call === 1) return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
    if (call === 2) return { body: { data: [{ gid: "1917", name: "ClearPath" }] } };
    if (call === 3) return { body: { data: { gid: "3000", name: "Test project" } } };
    return { status: 400, body: { errors: [{ message: "section: Unknown field" }] } };
  });
  try {
    await assert.rejects(
      () =>
        exportWorkspaceToAsana(
          "pat_1",
          { ...ws([task({ id: "t1", name: "Kickoff", phase: "Initiation" })]) } as Workspace,
          DEFAULT_ASANA_LABELS,
        ),
      (e: unknown) =>
        e instanceof AsanaApiError && e.step === "section" && /section step/.test(e.message) && /Unknown field/.test(e.message),
    );
  } finally {
    mocks.restore();
  }
});

test("Asana 401 gives a clear token rejected message and 429 is retried", async () => {
  const unauthorized = mockFetch(() => ({ status: 401, body: { errors: [{ message: "Not authorized" }] } }));
  try {
    await assert.rejects(
      () => getAsanaMe("bad"),
      (e: unknown) => e instanceof AsanaApiError && e.status === 401 && /token rejected/i.test(e.message),
    );
  } finally {
    unauthorized.restore();
  }

  const rateLimited = mockFetch((call) => {
    if (call === 1) return { status: 429, body: { errors: [{ message: "Rate limit" }] } };
    return { body: { data: { gid: "1", name: "ClearPath Solutions" } } };
  });
  try {
    const me = await getAsanaMe("pat_1");
    assert.equal(me.name, "ClearPath Solutions");
    assert.equal(rateLimited.calls.length, 2);
  } finally {
    rateLimited.restore();
  }
});
