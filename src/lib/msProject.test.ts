import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePlan } from "./planner";
import { workspaceSchedule } from "./schedule";
import { generateReport } from "./report";
import { buildExport } from "./export";
import { buildMsProjectModel, buildMsProjectXml, mspDurationIso, workingDaysInclusive } from "./msProject";

const BASE = {
  name: "Customer portal",
  client: "Acme",
  startDate: "2026-01-05", // Monday
  currency: "USD",
  ownerId: "user_test",
};

function softwarePlan() {
  return generatePlan({ ...BASE, brief: "Build a customer portal software application" });
}

test("MS Project model uses standard fields, phase summaries and subtasks", () => {
  const ws = softwarePlan();
  const sched = workspaceSchedule(ws);
  const model = buildMsProjectModel(ws, sched);

  const root = model.tasks[0];
  assert.equal(root.uid, 0);
  assert.equal(root.id, 0);
  assert.equal(root.outlineLevel, 0);
  assert.equal(root.wbs, "0");
  assert.equal(root.summary, true);
  assert.equal(root.start, sched.projectStart);
  assert.equal(root.finish, sched.projectFinish);
  assert.equal(root.type, 1);
  assert.equal(root.durationFormat, 7);

  const summaries = model.tasks.filter((t) => t.outlineLevel === 1);
  const leaves = model.tasks.filter((t) => t.outlineLevel === 2);
  assert.ok(summaries.length >= 4, "one summary task per phase");
  assert.ok(leaves.length >= ws.tasks.length, "all tasks and linked milestones are subtasks");
  for (const s of summaries) {
    assert.equal(s.summary, true);
    assert.equal(s.milestone, false);
    assert.match(s.wbs, /^\d+$/);
    const kids = leaves.filter((t) => t.wbs.startsWith(`${s.wbs}.`));
    assert.ok(kids.length > 0, `summary ${s.name} has subtasks`);
    assert.equal(s.start, kids.reduce((m, k) => (k.start < m ? k.start : m), kids[0].start));
    assert.equal(s.finish, kids.reduce((m, k) => (k.finish > m ? k.finish : m), kids[0].finish));
    assert.equal(s.cost, kids.reduce((sum, k) => sum + k.cost, 0));
    for (const k of kids) {
      assert.equal(k.summary, false);
      assert.ok(k.start >= s.start && k.finish <= s.finish);
    }
  }

  // Unique UIDs, sequential IDs, contiguous outline levels.
  assert.equal(new Set(model.tasks.map((t) => t.uid)).size, model.tasks.length);
  model.tasks.forEach((t, i) => assert.equal(t.id, i));

  // Each workspace task maps to a subtask with the engine dates, duration, progress and cost.
  for (const t of ws.tasks) {
    const m = model.tasks.find((x) => x.name === t.name && x.outlineLevel === 2);
    assert.ok(m, `task ${t.name} is in the MS Project model`);
    const s = sched.tasks[t.id];
    assert.equal(m.start, s.start);
    assert.equal(m.finish, s.finish);
    assert.equal(m.duration, t.duration);
    assert.equal(m.percentComplete, t.progress);
    assert.equal(m.critical, s.critical);
    assert.equal(m.totalSlack, s.totalFloat);
    assert.ok(m.notes.includes("Phase:"));
    assert.ok(m.notes.includes(`WBS: ${t.wbs}`));
    assert.ok(m.appWbs === t.wbs);
    assert.ok(m.cost > 0, "planner budget cost is mapped to the task");
    assert.ok(m.work.startsWith("PT") && m.work.endsWith("S"));
  }
});

test("MS Project model maps predecessors, lag, constraints, milestones, resources and assignments", () => {
  const ws = softwarePlan();
  const archTask = ws.tasks.find((t) => t.name === "Solution architecture and data model")!;
  archTask.constraintStart = "2026-01-20";
  const sched = workspaceSchedule(ws);
  const model = buildMsProjectModel(ws, sched);
  const byName = (name: string) => model.tasks.find((t) => t.name === name && t.outlineLevel === 2)!;

  const kickoff = byName("Project kickoff and charter");
  const reqs = byName("Requirements workshop and scope baseline");
  const arch = byName("Solution architecture and data model");
  const ux = byName("UX wireframes and clickable prototype");
  const frontend = byName("Frontend screens and user flows");
  assert.equal(arch.uid, model.tasks.find((t) => t.name === "Solution architecture and data model" && t.outlineLevel === 2)!.uid);

  // FS link from kickoff to requirements.
  const fs = reqs.predecessors.find((p) => p.predecessorUid === kickoff.uid);
  assert.ok(fs);
  assert.equal(fs!.type, "FS");
  assert.equal(fs!.lag, 0);

  // SS + 1 day lag from architecture to UX wireframes.
  const ss = ux.predecessors.find((p) => p.predecessorUid === arch.uid);
  assert.ok(ss);
  assert.equal(ss!.type, "SS");
  assert.equal(ss!.lag, 1);

  // Frontend has FS predecessors.
  assert.ok(frontend.predecessors.length >= 1);
  for (const p of frontend.predecessors) assert.equal(p.type, "FS");

  // Constraint "Start No Earlier Than" (type 4) with the date at 08:00.
  assert.equal(arch.constraintType, 4);
  assert.equal(arch.constraintDate, "2026-01-20T08:00:00");
  assert.equal(kickoff.constraintType, 0);
  assert.equal(kickoff.constraintDate, undefined);

  // Linked milestones become zero-duration subtasks with an FS link to their task.
  const ms = byName("Scope approved");
  assert.ok(ms);
  assert.equal(ms.milestone, true);
  assert.equal(ms.summary, false);
  assert.equal(ms.duration, 0);
  assert.equal(ms.work, "PT0H0M0S");
  const reqsTask = ws.tasks.find((t) => t.name === "Requirements workshop and scope baseline")!;
  assert.ok(reqsTask);
  assert.ok(ms.predecessors.some((p) => p.predecessorUid === reqs.uid && p.type === "FS" && p.lag === 0));

  // Resources and assignments.
  assert.ok(model.resources.length > 0);
  const resUids = new Set(model.resources.map((r) => r.uid));
  for (const r of model.resources) {
    assert.equal(r.type, 1);
    assert.equal(r.id, r.uid);
    assert.ok(r.name.length > 0);
  }
  assert.equal(new Set(model.assignments.map((a) => a.uid)).size, model.assignments.length);
  const leafUids = new Set(model.tasks.filter((t) => !t.summary).map((t) => t.uid));
  for (const a of model.assignments) {
    assert.ok(leafUids.has(a.taskUid));
    assert.ok(resUids.has(a.resourceUid));
    const task = model.tasks.find((t) => t.uid === a.taskUid)!;
    assert.equal(a.percentWorkComplete, task.percentComplete);
    assert.equal(a.cost, task.cost);
    assert.equal(a.units, 1);
    assert.equal(a.work, task.work);
    assert.ok(model.resources.find((r) => r.uid === a.resourceUid)!.name === task.assignee);
  }
});

test("MS Project XML has the standard namespace, element order, duration format and links", () => {
  const ws = softwarePlan();
  ws.name = "Portal & <Mobile> \"Phase\"";
  ws.calendar = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-01-07"] };
  const archTask = ws.tasks.find((t) => t.name === "Solution architecture and data model")!;
  archTask.constraintStart = "2026-01-20";
  const sched = workspaceSchedule(ws);
  const model = buildMsProjectModel(ws, sched);
  const xml = buildMsProjectXml(ws, sched);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'));
  assert.ok(xml.includes('<Project xmlns="http://schemas.microsoft.com/project">'));
  assert.ok(xml.includes("<Name>Portal &amp; &lt;Mobile&gt; &quot;Phase&quot;</Name>"));
  assert.ok(!xml.includes("NewTasksAreManual"));
  assert.ok(!xml.includes("ExceptionUid"));

  // Project calendar and working-time assumptions.
  assert.ok(xml.includes("<CalendarUID>1</CalendarUID>"));
  assert.ok(xml.includes("<Name>Standard</Name>"));
  assert.ok(xml.includes("<MinutesPerDay>480</MinutesPerDay>"));
  assert.ok(xml.includes("<MinutesPerWeek>2400</MinutesPerWeek>"));
  assert.ok(xml.includes("<DaysPerMonth>20</DaysPerMonth>"));
  assert.ok(xml.includes("<CurrencySymbol>$</CurrencySymbol>"));
  assert.ok(xml.includes("<CurrencyCode>USD</CurrencyCode>"));
  assert.ok(xml.includes("<CurrencySymbolPosition>0</CurrencySymbolPosition>"));
  assert.equal((xml.match(/<WeekDay>/g) || []).length, 7);
  // Sunday (DayType 1) and Saturday (7) are non-working; Wednesday holiday is an exception.
  assert.ok(xml.includes("<WeekDay><DayType>1</DayType><DayWorking>0</DayWorking></WeekDay>"));
  assert.ok(xml.includes("<WeekDay><DayType>7</DayType><DayWorking>0</DayWorking></WeekDay>"));
  assert.ok(xml.includes("<FromDate>2026-01-07T00:00:00</FromDate>"));
  assert.ok(xml.includes("<DayWorking>0</DayWorking>"));
  assert.ok(xml.includes("<StartDate>2026-01-05T08:00:00</StartDate>"));
  assert.ok(xml.includes(`<FinishDate>${sched.projectFinish}T17:00:00</FinishDate>`));

  // Project top-level element order (a subset of the MSPDI Project sequence).
  const projectOrder = [
    "SaveVersion", "Name", "Title", "Subject", "Author", "CreationDate", "ScheduleFromStart", "StartDate", "FinishDate",
    "CurrencyDigits", "CurrencySymbol", "CurrencyCode", "CurrencySymbolPosition", "CalendarUID", "DefaultStartTime",
    "DefaultFinishTime", "MinutesPerDay", "MinutesPerWeek", "DaysPerMonth", "DefaultTaskType", "DurationFormat",
    "WeekStartDay", "Calendars", "Tasks", "Resources", "Assignments",
  ];
  let last = -1;
  for (const name of projectOrder) {
    const idx = xml.indexOf(`<${name}>`);
    assert.ok(idx > last, `Project element ${name} is in schema order`);
    last = idx;
  }

  // Task blocks and element order (a subset of the MSPDI Task sequence).
  const taskOrder = [
    "UID", "ID", "Name", "Type", "IsNull", "WBS", "OutlineNumber", "OutlineLevel", "Start", "Finish",
    "Duration", "DurationFormat", "Work", "Milestone", "Summary", "Critical", "EarlyStart", "EarlyFinish",
    "LateStart", "LateFinish", "FreeSlack", "TotalSlack", "FixedCost", "FixedCostAccrual", "PercentComplete",
    "Cost", "RemainingCost", "ConstraintType", "ConstraintDate", "Notes",
  ];
  const blocks = [...xml.matchAll(/<Task>([\s\S]*?)<\/Task>/g)].map((m) => m[1]);
  assert.equal(blocks.length, model.tasks.length);
  for (const block of blocks) {
    const top = block.replace(/<PredecessorLink>[\s\S]*?<\/PredecessorLink>/g, "").replace(/<Baseline>[\s\S]*?<\/Baseline>/g, "");
    const tags = [...top.matchAll(/<([A-Za-z][A-Za-z0-9]*)>/g)].map((m) => m[1]);
    let pos = -1;
    for (const t of tags) {
      const at = taskOrder.indexOf(t);
      if (at < 0) continue;
      assert.ok(at >= pos, `Task element ${t} is in schema order`);
      pos = at;
    }
    assert.ok(block.includes("<Duration>PT") && block.includes("</Duration>"));
    assert.match(block, /<Duration>PT\d+H\d+M0S<\/Duration>/);
  }

  // Project summary and phase summary tasks.
  assert.equal(blocks[0].includes("<Summary>1</Summary>"), true);
  assert.equal(blocks[0].includes("<UID>0</UID>"), true);
  const summaryBlock = blocks.find((b) => b.includes("<Name>Design</Name>"))!;
  assert.ok(summaryBlock.includes("<Summary>1</Summary>"));
  assert.ok(summaryBlock.includes("<OutlineLevel>1</OutlineLevel>"));

  // 1 working day = PT8H0M0S; 2 days = PT16H0M0S.
  assert.equal(mspDurationIso(1), "PT8H0M0S");
  const oneDay = blocks.find((b) => b.includes("<Name>Design review sign-off</Name>"))!;
  assert.ok(oneDay.includes("<Duration>PT8H0M0S</Duration>"));
  const twoDay = blocks.find((b) => b.includes("<Name>Project kickoff and charter</Name>"))!;
  assert.ok(twoDay.includes("<Duration>PT16H0M0S</Duration>"));
  assert.ok(twoDay.includes("<OutlineLevel>2</OutlineLevel>"));
  assert.ok(twoDay.includes("<WBS>1.1</WBS>"));
  assert.ok(twoDay.includes("<OutlineNumber>1.1</OutlineNumber>"));

  // FS link encoded as Type 1; SS with 1 day lag encoded as Type 3 and LinkLag 4800 tenths of a minute.
  const archUid = model.tasks.find((t) => t.name === "Solution architecture and data model" && t.outlineLevel === 2)!.uid;
  const uxBlock = blocks.find((b) => b.includes("<Name>UX wireframes and clickable prototype</Name>"))!;
  const ssLink = uxBlock.match(new RegExp(`<PredecessorLink><PredecessorUID>${archUid}</PredecessorUID><Type>(\\d+)</Type><CrossProject>0</CrossProject><LinkLag>(-?\\d+)</LinkLag><LagFormat>7</LagFormat></PredecessorLink>`));
  assert.ok(ssLink, "SS predecessor link for UX wireframes");
  assert.equal(ssLink![1], "3");
  assert.equal(ssLink![2], "4800");
  const reqBlock = blocks.find((b) => b.includes("<Name>Requirements workshop and scope baseline</Name>"))!;
  assert.match(reqBlock, /<PredecessorLink><PredecessorUID>\d+<\/PredecessorUID><Type>1<\/Type><CrossProject>0<\/CrossProject><LinkLag>0<\/LinkLag><LagFormat>7<\/LagFormat><\/PredecessorLink>/);

  // Constraint: SNET (4) with date.
  const archBlock = blocks.find((b) => b.includes("<Name>Solution architecture and data model</Name>"))!;
  assert.ok(archBlock.includes("<ConstraintType>4</ConstraintType>"));
  assert.ok(archBlock.includes("<ConstraintDate>2026-01-20T08:00:00</ConstraintDate>"));

  // Milestone block: zero duration, milestone flag.
  const msBlock = blocks.find((b) => b.includes("<Name>Scope approved</Name>"))!;
  assert.ok(msBlock.includes("<Milestone>1</Milestone>"));
  assert.ok(msBlock.includes("<Summary>0</Summary>"));
  assert.ok(msBlock.includes("<Duration>PT0H0M0S</Duration>"));
  assert.ok(msBlock.includes("<Work>PT0H0M0S</Work>"));

  // Baselines exist because the planner sets an initial baseline.
  assert.ok(twoDay.includes("<Baseline><Number>0</Number><Start>"));
  assert.ok(twoDay.includes("<DurationFormat>7</DurationFormat></Baseline>"));

  // Every predecessor and assignment UID points to a real task/resource.
  const taskUids = new Set(model.tasks.map((t) => String(t.uid)));
  for (const m of xml.matchAll(/<PredecessorUID>(\d+)<\/PredecessorUID>/g)) assert.ok(taskUids.has(m[1]));
  const resourceUids = new Set(model.resources.map((r) => String(r.uid)));
  const assignmentBlocks = [...xml.matchAll(/<Assignment>([\s\S]*?)<\/Assignment>/g)].map((m) => m[1]);
  assert.equal(assignmentBlocks.length, model.assignments.length);
  for (const a of assignmentBlocks) {
    const tuid = a.match(/<TaskUID>(\d+)<\/TaskUID>/)![1];
    const ruid = a.match(/<ResourceUID>(\d+)<\/ResourceUID>/)![1];
    assert.ok(taskUids.has(tuid));
    assert.ok(resourceUids.has(ruid));
    const top = a.replace(/<TimephasedData>.*?<\/TimephasedData>/g, "");
    // Assignment element order: UID, TaskUID, ResourceUID, PercentWorkComplete, Cost, Finish, Start, Units, Work.
    const order = ["UID", "TaskUID", "ResourceUID", "PercentWorkComplete", "Cost", "Finish", "Start", "Units", "Work"];
    const positions = order.map((n) => top.indexOf(`<${n}>`));
    for (let i = 1; i < positions.length; i++) assert.ok(positions[i] > positions[i - 1], `Assignment ${order[i]} is in schema order`);
  }
});

test("all existing export formats still build for a generated plan", async () => {
  const ws = softwarePlan();
  const report = generateReport(ws, { lang: "en" });
  for (const format of ["xlsx", "csv", "docx", "pdf", "xml", "json"] as const) {
    const buf = await buildExport(ws, report, format === "json" ? "json" : "plan", format);
    assert.ok(buf.length > 0, `${format} export has content`);
    if (format === "xml") {
      const text = buf.toString("utf8");
      assert.ok(text.includes('<Project xmlns="http://schemas.microsoft.com/project">'));
      assert.ok(text.includes("<PredecessorLink>"));
    }
    if (format === "csv") {
      const text = buf.toString("utf8");
      assert.ok(text.includes("Dependencies"));
      assert.ok(text.includes("FS"));
    }
    if (format === "json") {
      const data = JSON.parse(buf.toString("utf8"));
      assert.equal(data.format, "clearpath-project");
      assert.equal(data.tasks.length, ws.tasks.length);
    }
  }
});

test("workingDaysInclusive handles weekends and holidays", () => {
  const cal = { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-01-07"] };
  assert.equal(workingDaysInclusive("2026-01-05", "2026-01-09", cal), 4); // Wed holiday
  assert.equal(workingDaysInclusive("2026-01-05", "2026-01-05", cal), 1);
  assert.equal(workingDaysInclusive("2026-01-05", "2026-01-12", cal), 5); // includes next Monday
});
