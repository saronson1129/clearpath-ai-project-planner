import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMondayBoard, DEFAULT_MONDAY_LABELS, priorityColumnDefaults } from "./mondayMapping";
import { mondayBoardUrl } from "./mondayExport";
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

test("Monday board uses plan phases as groups in first-appearance order and keeps task order", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation", wbs: "1" }),
    task({ id: "t2", name: "Design screens", phase: "Design", wbs: "2" }),
    task({ id: "t3", name: "Design review", phase: "Design", wbs: "3" }),
    task({ id: "t4", name: "Go live", phase: "Deploy", wbs: "4" }),
  ]);
  const board = buildMondayBoard(plan);
  assert.equal(board.name, "Test project");
  assert.deepEqual(board.groups.map((g) => g.name), ["Initiation", "Design", "Deploy"]);
  assert.deepEqual(board.groups[1].items.map((i) => i.name), ["Design screens", "Design review"]);
  assert.deepEqual(board.groups.map((g) => g.items.map((i) => i.taskId)), [["t1"], ["t2", "t3"], ["t4"]]);
});

test("Monday board puts tasks with no phase in a General group when other tasks have phases", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation" }),
    task({ id: "t2", name: "Misc work", phase: "" }),
    task({ id: "t3", name: "Even more work" }),
  ]);
  const board = buildMondayBoard(plan);
  assert.deepEqual(board.groups.map((g) => g.name), ["Initiation", DEFAULT_MONDAY_LABELS.general]);
  assert.deepEqual(board.groups[1].items.map((i) => i.taskId), ["t2", "t3"]);
});

test("Monday board uses To Do, In Progress and Done when no task has a phase", () => {
  const plan = ws([
    task({ id: "t1", name: "Not started", progress: 0 }),
    task({ id: "t2", name: "Half done", progress: 50 }),
    task({ id: "t3", name: "Finished", progress: 100 }),
    task({ id: "t4", name: "Also not started", progress: 0 }),
  ]);
  const board = buildMondayBoard(plan);
  assert.deepEqual(board.groups.map((g) => g.name), ["To Do", "In Progress", "Done"]);
  assert.deepEqual(board.groups[0].items.map((i) => i.name), ["Not started", "Also not started"]);
  assert.deepEqual(board.groups[1].items.map((i) => i.name), ["Half done"]);
  assert.deepEqual(board.groups[2].items.map((i) => i.name), ["Finished"]);
});

test("Monday columns include Description, Due date, Priority and Owner only when tasks have owners", () => {
  const noOwners = buildMondayBoard(ws([task({ id: "t1", name: "Plan the work", phase: "Plan" })]));
  assert.deepEqual(
    noOwners.columns.map((c) => [c.key, c.title, c.type]),
    [
      ["description", "Description", "long_text"],
      ["dueDate", "Due date", "date"],
      ["priority", "Priority", "status"],
    ],
  );
  const priority = noOwners.columns.find((c) => c.key === "priority");
  assert.equal(priority?.defaults, priorityColumnDefaults());
  const parsed = JSON.parse(priority?.defaults || "{}") as { labels?: { label: string }[] };
  assert.deepEqual(parsed.labels?.map((l) => l.label), ["Low", "Medium", "High", "Critical"]);

  const withOwners = buildMondayBoard(ws([task({ id: "t1", name: "Plan the work", assignee: "Ana Gomez" })]));
  assert.deepEqual(withOwners.columns.map((c) => c.key), ["description", "dueDate", "priority", "owner"]);
  assert.equal(withOwners.columns[3].type, "text");
});

test("Monday item has description, due date, priority label and owner column values", () => {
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
  const board = buildMondayBoard(plan);
  const [item, bare] = board.groups[0].items;
  assert.equal(item.name, "Build the portal");
  assert.deepEqual(item.columnValues.dueDate, { date: "2026-02-06" });
  assert.deepEqual(item.columnValues.priority, { label: "High" });
  assert.deepEqual(item.columnValues.owner, { text: "Ana Gomez" });
  assert.deepEqual(item.columnValues.description?.text.split("\n"), [
    "Owner: Ana Gomez",
    "Duration: 5 days",
    "Start: 2026-02-02",
    "Finish: 2026-02-06",
    "Deliverable: Portal v1",
    "Notes: Use the approved layout.",
    "",
    "Subtasks:",
    "- [ ] Set up the database",
    "- [ ] Build the login page",
  ]);

  // A task with no dates, priority, owner or subtasks has only the description and duration.
  assert.equal(bare.columnValues.dueDate, undefined);
  assert.equal(bare.columnValues.priority, undefined);
  assert.equal(bare.columnValues.owner, undefined);
  assert.equal(bare.columnValues.description?.text, "Duration: 0 days");
});

test("Monday board accepts another language label set for columns, groups and values", () => {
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
    ...DEFAULT_MONDAY_LABELS,
    description: "Descripción",
    dueDate: "Fecha límite",
    priority: "Prioridad",
    owner: "Responsable",
    duration: "Duración",
    days: "días",
    start: "Inicio",
    finish: "Fin",
    low: "Baja",
  };
  const board = buildMondayBoard(plan, labels);
  assert.deepEqual(board.groups.map((g) => g.name), ["Diseño"]);
  const item = board.groups[0].items[0];
  assert.deepEqual(item.columnValues.priority, { label: "Baja" });
  assert.equal(item.columnValues.description?.text.split("\n")[0], "Responsable: Luis");
  assert.equal(item.columnValues.description?.text.split("\n")[1], "Duración: 2 días");
  assert.ok(board.columns.some((c) => c.title === "Fecha límite"));
  const parsed = JSON.parse(priorityColumnDefaults(labels)) as { labels?: { label: string }[] };
  assert.equal(parsed.labels?.[0].label, "Baja");
});

test("Monday board handles a plan with no tasks and an empty name", () => {
  const board = buildMondayBoard(ws([], ""));
  assert.equal(board.name, "ClearPath project");
  assert.deepEqual(board.groups.map((g) => g.name), ["To Do", "In Progress", "Done"]);
  assert.deepEqual(board.groups.map((g) => g.items.length), [0, 0, 0]);
  assert.deepEqual(board.columns.map((c) => c.key), ["description", "dueDate", "priority"]);
});

test("Monday board URL uses the returned URL, then the account slug, then the public URL", () => {
  assert.equal(mondayBoardUrl("42", "acme", "https://acme.monday.com/boards/42"), "https://acme.monday.com/boards/42");
  assert.equal(mondayBoardUrl("42", "acme"), "https://acme.monday.com/boards/42");
  assert.equal(mondayBoardUrl("42"), "https://monday.com/boards/42");
});
