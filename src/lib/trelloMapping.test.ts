import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTrelloBoard, DEFAULT_TRELLO_LABELS } from "./trelloMapping";
import { trelloAuthorizeUrl } from "./trello";
import { labelColor } from "./trelloExport";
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

test("Trello board uses plan phases as lists in first-appearance order and keeps task order", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation", wbs: "1" }),
    task({ id: "t2", name: "Design screens", phase: "Design", wbs: "2" }),
    task({ id: "t3", name: "Design review", phase: "Design", wbs: "3" }),
    task({ id: "t4", name: "Go live", phase: "Deploy", wbs: "4" }),
  ]);
  const board = buildTrelloBoard(plan);
  assert.equal(board.name, "Test project");
  assert.deepEqual(board.lists.map((l) => l.name), ["Initiation", "Design", "Deploy"]);
  assert.deepEqual(board.lists.map((l) => l.pos), [1, 2, 3]);
  assert.deepEqual(board.lists[1].cards.map((c) => c.name), ["Design screens", "Design review"]);
  assert.deepEqual(board.lists[1].cards.map((c) => c.pos), [1, 2]);
  assert.deepEqual(board.lists.map((l) => l.cards.map((c) => c.taskId)), [["t1"], ["t2", "t3"], ["t4"]]);
});

test("Trello board puts tasks with no phase in a General list when other tasks have phases", () => {
  const plan = ws([
    task({ id: "t1", name: "Kickoff", phase: "Initiation" }),
    task({ id: "t2", name: "Misc work", phase: "" }),
    task({ id: "t3", name: "Even more work" }),
  ]);
  const board = buildTrelloBoard(plan);
  assert.deepEqual(board.lists.map((l) => l.name), ["Initiation", DEFAULT_TRELLO_LABELS.general]);
  assert.deepEqual(board.lists[1].cards.map((c) => c.taskId), ["t2", "t3"]);
});

test("Trello board uses To Do, In Progress and Done when no task has a phase", () => {
  const plan = ws([
    task({ id: "t1", name: "Not started", progress: 0 }),
    task({ id: "t2", name: "Half done", progress: 50 }),
    task({ id: "t3", name: "Finished", progress: 100 }),
    task({ id: "t4", name: "Also not started", progress: 0 }),
  ]);
  const board = buildTrelloBoard(plan);
  assert.deepEqual(board.lists.map((l) => l.name), ["To Do", "In Progress", "Done"]);
  assert.deepEqual(board.lists[0].cards.map((c) => c.name), ["Not started", "Also not started"]);
  assert.deepEqual(board.lists[1].cards.map((c) => c.name), ["Half done"]);
  assert.deepEqual(board.lists[2].cards.map((c) => c.name), ["Finished"]);
});

test("Trello card has description, due date, priority label and subtasks checklist", () => {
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
      progress: 30,
      priority: "high",
      subtasks: ["Set up the database", "Build the login page"],
    }),
    task({ id: "t2", name: "Milestone check", phase: "Build", duration: 0, progress: 0 }),
  ]);
  const board = buildTrelloBoard(plan);
  const [card, noDue] = board.lists[0].cards;
  assert.equal(card.name, "Build the portal");
  assert.equal(card.due, "2026-02-06");
  assert.deepEqual(card.labels, ["High priority"]);
  const lines = card.desc.split("\n");
  assert.deepEqual(lines, [
    "Owner: Ana Gomez",
    "Duration: 5 days",
    "Start: 2026-02-02",
    "Finish: 2026-02-06",
    "Deliverable: Portal v1",
    "Notes: Use the approved layout.",
  ]);
  assert.deepEqual(card.checklists, [
    { name: "Subtasks", items: [{ name: "Set up the database", complete: false }, { name: "Build the login page", complete: false }] },
  ]);

  // A task with no finish date has no due date and no label or checklist by default.
  assert.equal(noDue.due, undefined);
  assert.deepEqual(noDue.labels, []);
  assert.deepEqual(noDue.checklists, []);
  assert.equal(noDue.desc, "Duration: 0 days");
});

test("Trello board accepts another language label set for lists, labels and descriptions", () => {
  const plan = ws([task({ id: "t1", name: "Tarea", phase: "Diseño", assignee: "Luis", duration: 2, start: "2026-03-02", finish: "2026-03-03", progress: 10, priority: "low" })]);
  const labels = {
    ...DEFAULT_TRELLO_LABELS,
    owner: "Responsable",
    duration: "Duración",
    days: "días",
    start: "Inicio",
    finish: "Fin",
    low: "Prioridad baja",
    subtasks: "Subtareas",
    boardDescription: "Exportado desde ClearPath Project & Benefits Solutions.",
  };
  const board = buildTrelloBoard(plan, labels);
  assert.equal(board.desc, "Exportado desde ClearPath Project & Benefits Solutions.");
  assert.deepEqual(board.lists.map((l) => l.name), ["Diseño"]);
  const card = board.lists[0].cards[0];
  assert.deepEqual(card.labels, ["Prioridad baja"]);
  assert.equal(card.desc.split("\n")[0], "Responsable: Luis");
  assert.equal(card.desc.split("\n")[1], "Duración: 2 días");
});

test("Trello board handles a plan with no tasks and an empty name", () => {
  const board = buildTrelloBoard(ws([], ""));
  assert.equal(board.name, "ClearPath project");
  assert.deepEqual(board.lists.map((l) => l.name), ["To Do", "In Progress", "Done"]);
  assert.deepEqual(board.lists.map((l) => l.cards.length), [0, 0, 0]);
});

test("Trello label colors follow priority labels", () => {
  const labels = DEFAULT_TRELLO_LABELS;
  assert.equal(labelColor(labels.high, labels, 0), "red");
  assert.equal(labelColor(labels.medium, labels, 1), "yellow");
  assert.equal(labelColor(labels.low, labels, 2), "green");
  assert.equal(labelColor("Other", labels, 0), "blue");
});

test("Trello authorize URL has the required parameters and return URL", () => {
  const url = trelloAuthorizeUrl("https://clearpath.example.com/api/integrations/trello/callback", "abc123");
  assert.equal(
    url,
    "https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&key=abc123&name=ClearPath%20Project%20%26%20Benefits%20Solutions&return_url=https%3A%2F%2Fclearpath.example.com%2Fapi%2Fintegrations%2Ftrello%2Fcallback",
  );
});
