import test from "node:test";
import assert from "node:assert/strict";
import { addUnits, fromDay, toDay, weekdayOf } from "./engine";
import {
  buildCommsSchedule,
  defaultOpenEnrollmentInput,
  generateOpenEnrollmentPlan,
  openEnrollmentReadiness,
  openEnrollmentWorkspace,
  OPEN_ENROLLMENT_BENEFITS,
  OPEN_ENROLLMENT_PHASES,
  OPEN_ENROLLMENT_TASKS,
  validateOpenEnrollmentInput,
  type OpenEnrollmentInput,
} from "./openEnrollment";
import { workspaceSchedule } from "./schedule";
import { buildMsProjectXml } from "./msProject";
import { buildOpenEnrollmentXlsx } from "./openEnrollmentXlsx";

const ALL_BENEFITS: OpenEnrollmentInput["benefits"] = [
  "medical",
  "dental",
  "vision",
  "life",
  "life-basic",
  "life-additional",
  "life-whole",
  "life-universal",
  "cancer",
  "hospital-indemnity",
  "critical-illness",
  "disability",
  "hsa",
  "fsa",
];
const WORK_CAL = { workingDays: [1, 2, 3, 4, 5], holidays: [] as string[] };
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function baseInput(over: Partial<OpenEnrollmentInput> = {}): OpenEnrollmentInput {
  return {
    company: "Acme Inc",
    planYear: 2028,
    oeStart: "2027-11-01",
    oeEnd: "2027-11-12",
    planYearStart: "2028-01-01",
    benefits: ALL_BENEFITS,
    employees: "51-250",
    broker: "yes",
    ...over,
  };
}

test("validation rejects bad dates, missing benefits and bad broker choice", () => {
  assert.equal(validateOpenEnrollmentInput({ ...baseInput(), oeEnd: "2027-10-31" }).ok, false);
  const badPlan = validateOpenEnrollmentInput({ ...baseInput(), planYearStart: "2027-11-12" });
  assert.equal(badPlan.ok, false);
  assert.match(badPlan.ok ? "" : badPlan.error, /plan year start date must be after/i);

  const noBenefits = validateOpenEnrollmentInput({ ...baseInput(), benefits: [] });
  assert.equal(noBenefits.ok, false);
  assert.match(noBenefits.ok ? "" : noBenefits.error, /at least one benefit/i);

  assert.equal(validateOpenEnrollmentInput({ ...baseInput(), broker: "maybe" }).ok, false);
  assert.equal(validateOpenEnrollmentInput({ ...baseInput(), planYear: 1900 }).ok, false);

  const ok = validateOpenEnrollmentInput(baseInput());
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.planYear, 2028);
    assert.equal(ok.value.company, "Acme Inc");
  }
});

test("new life benefit options are accepted, kept in the plan input and listed in the workbook", async () => {
  const labels = OPEN_ENROLLMENT_BENEFITS.map((b) => b.label);
  const lifeLabels = ["Group Term Life", "Group Basic Life Insurance", "Additional Life Insurance", "Whole Life Insurance", "Group Universal Life Insurance"];
  const start = labels.indexOf("Group Term Life");
  assert.deepEqual(labels.slice(start, start + lifeLabels.length), lifeLabels);

  const input = baseInput({ benefits: ["medical", "life-basic", "life-additional", "life-whole", "life-universal"] });
  const checked = validateOpenEnrollmentInput(input);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  assert.deepEqual(checked.value.benefits, input.benefits);
  const generated = generateOpenEnrollmentPlan(checked.value);
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  assert.deepEqual(generated.plan.input.benefits, input.benefits);
  // New life options do not add tasks, and they do not add the HSA/FSA task.
  assert.equal(generated.plan.tasks.length, 41);
  assert.equal(generated.plan.tasks.some((t) => t.id === "comp-hsa-fsa"), false);

  const buf = await buildOpenEnrollmentXlsx(generated.plan, "2027-01-02");
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  await wb.xlsx.load(arrayBuffer);
  const readiness = wb.getWorksheet("Readiness")!;
  let benefitText = "";
  readiness.eachRow((row) => {
    if (row.getCell(1).value === "Benefits offered") benefitText = String(row.getCell(2).value);
  });
  for (const label of ["Group Basic Life Insurance", "Additional Life Insurance", "Whole Life Insurance", "Group Universal Life Insurance"]) {
    assert.ok(benefitText.includes(label), `${label} is in the workbook`);
  }
});

test("cancer, hospital indemnity and critical illness options are accepted, kept in the plan input and listed in the workbook", async () => {
  const labels = OPEN_ENROLLMENT_BENEFITS.map((b) => b.label);
  const newLabels = ["Group Universal Life Insurance", "Cancer Insurance", "Hospital Indemnity Insurance", "Critical Illness Insurance"];
  const start = labels.indexOf("Group Universal Life Insurance");
  assert.deepEqual(labels.slice(start, start + newLabels.length), newLabels);

  const input = baseInput({ benefits: ["medical", "cancer", "hospital-indemnity", "critical-illness"] });
  const checked = validateOpenEnrollmentInput(input);
  assert.equal(checked.ok, true);
  if (!checked.ok) return;
  assert.deepEqual(checked.value.benefits, input.benefits);
  const generated = generateOpenEnrollmentPlan(checked.value);
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  assert.deepEqual(generated.plan.input.benefits, input.benefits);
  // New options do not add tasks, and they do not add the HSA/FSA task.
  assert.equal(generated.plan.tasks.length, 41);
  assert.equal(generated.plan.tasks.some((t) => t.id === "comp-hsa-fsa"), false);

  const buf = await buildOpenEnrollmentXlsx(generated.plan, "2027-01-02");
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  await wb.xlsx.load(arrayBuffer);
  const readiness = wb.getWorksheet("Readiness")!;
  let benefitText = "";
  readiness.eachRow((row) => {
    if (row.getCell(1).value === "Benefits offered") benefitText = String(row.getCell(2).value);
  });
  for (const label of ["Cancer Insurance", "Hospital Indemnity Insurance", "Critical Illness Insurance"]) {
    assert.ok(benefitText.includes(label), `${label} is in the workbook`);
  }
});

test("default input picks next November window and the next plan year", () => {
  const d = defaultOpenEnrollmentInput("2027-01-02");
  assert.equal(d.planYear, 2028);
  assert.match(d.oeStart, /^2027-11-/);
  assert.match(d.oeEnd, /^2027-11-/);
  assert.equal(weekdayOf(toDay(d.oeStart)), 1, "open enrollment starts on a Monday");
  assert.equal(weekdayOf(toDay(d.oeEnd)), 5, "open enrollment ends on a Friday");
  assert.equal(d.planYearStart, "2028-01-01");
  assert.equal(validateOpenEnrollmentInput(d).ok, true);
});

test("catalog has 42 tasks across the 6 phases and every task except the first has dependencies", () => {
  assert.equal(OPEN_ENROLLMENT_TASKS.length, 42);
  const phases = new Set(OPEN_ENROLLMENT_TASKS.map((t) => t.phase));
  assert.deepEqual([...phases].sort(), [...OPEN_ENROLLMENT_PHASES].sort());
  for (const slot of OPEN_ENROLLMENT_TASKS) {
    if (slot.id === "plan-strategy") continue;
    assert.ok(slot.deps.length > 0, `${slot.id} must have dependencies`);
  }
});

test("all benefits: 42 tasks with valid dates and consistent finish-to-start dependencies", () => {
  const generated = generateOpenEnrollmentPlan(baseInput());
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  const plan = generated.plan;
  assert.equal(plan.tasks.length, 42);

  const byId = new Map(plan.tasks.map((t) => [t.id, t]));
  for (const t of plan.tasks) {
    assert.equal(t.status, "Not started");
    assert.match(t.start, ISO_DAY);
    assert.match(t.due, ISO_DAY);
    assert.ok(t.start <= t.due, `${t.id} start must be on or before due`);
    assert.ok(t.owner.length > 0, `${t.id} needs an owner`);
    for (const depId of t.dependencies) {
      const pred = byId.get(depId);
      assert.ok(pred, `${t.id} depends on included task ${depId}`);
      // Finish-to-start: the successor starts at least one working day after the predecessor finishes.
      const earliest = addUnits(toDay(pred!.due), 1, "working", WORK_CAL);
      assert.ok(toDay(t.start) >= earliest, `${t.id} starts after ${depId} finishes`);
    }
  }
  // Compliance tasks are always included, and the HSA/FSA task is included when those benefits are selected.
  for (const id of ["comp-aca", "comp-notices", "comp-documents", "comp-cobra", "comp-hsa-fsa"]) {
    assert.ok(byId.has(id), `${id} is always included when all benefits are selected`);
  }
  // All phases are present in order.
  const order = plan.tasks.map((t) => t.phase).filter((p, i, arr) => i === 0 || p !== arr[i - 1]);
  assert.deepEqual(order, [...OPEN_ENROLLMENT_PHASES]);
  // Same input gives the same plan (deterministic).
  const again = generateOpenEnrollmentPlan(baseInput());
  assert.equal(again.ok, true);
  if (again.ok) assert.deepEqual(again.plan.tasks, plan.tasks);
});

test("HSA/FSA task appears only when HSA or FSA is selected", () => {
  const none = generateOpenEnrollmentPlan(baseInput({ benefits: ["medical", "dental"] }));
  assert.equal(none.ok, true);
  if (!none.ok) return;
  assert.equal(none.plan.tasks.length, 41);
  assert.equal(none.plan.tasks.some((t) => t.id === "comp-hsa-fsa"), false);
  // The other tasks still have dependencies that fit when the HSA/FSA task is not included.
  const notices = none.plan.tasks.find((t) => t.id === "comp-notices")!;
  assert.deepEqual(notices.dependencies, ["comp-aca"]);

  for (const benefit of ["hsa", "fsa"] as const) {
    const plan = generateOpenEnrollmentPlan(baseInput({ benefits: ["medical", benefit] }));
    assert.equal(plan.ok, true);
    if (plan.ok) {
      assert.equal(plan.plan.tasks.length, 42);
      assert.equal(plan.plan.tasks.some((t) => t.id === "comp-hsa-fsa"), true);
      const noticesWith = plan.plan.tasks.find((t) => t.id === "comp-notices")!;
      assert.deepEqual(noticesWith.dependencies, ["comp-aca", "comp-hsa-fsa"]);
    }
  }
});

test("broker choice changes the carrier comparison task but keeps the task count", () => {
  const yes = generateOpenEnrollmentPlan(baseInput({ broker: "yes" }));
  const no = generateOpenEnrollmentPlan(baseInput({ broker: "no" }));
  assert.equal(yes.ok && no.ok, true);
  if (!yes.ok || !no.ok) return;
  const a = yes.plan.tasks.find((t) => t.id === "plan-quotes")!;
  const b = no.plan.tasks.find((t) => t.id === "plan-quotes")!;
  assert.equal(a.owner, "Broker / TPA");
  assert.match(a.name, /broker/i);
  assert.equal(b.owner, "Benefits Manager");
  assert.match(b.name, /quotes/i);
  assert.notEqual(a.name, b.name);
  assert.equal(yes.plan.tasks.length, 42);
  assert.equal(no.plan.tasks.length, 42);
});

test("impossible date sequences return a clear error instead of invented dates", () => {
  // Open enrollment window too short for the During tasks.
  const short = generateOpenEnrollmentPlan(baseInput({ oeStart: "2027-11-01", oeEnd: "2027-11-02" }));
  assert.equal(short.ok, false);
  assert.match(short.ok ? "" : short.error, /open enrollment window is too short/i);

  // Plan year start too soon after open enrollment ends.
  const tight = generateOpenEnrollmentPlan(baseInput({ planYearStart: "2027-11-15" }));
  assert.equal(tight.ok, false);
  assert.match(tight.ok ? "" : tight.error, /plan year start date is too soon/i);
  assert.match(tight.ok ? "" : tight.error, /on or after/i);
});

test("communications schedule has 11 dated messages in date order", () => {
  const input = baseInput();
  const comms = buildCommsSchedule(input);
  assert.equal(comms.length, 11);
  for (const c of comms) {
    assert.match(c.sendDate, ISO_DAY);
    assert.ok(c.subject.length > 0);
  }
  for (let i = 1; i < comms.length; i++) {
    assert.ok(comms[i - 1].sendDate <= comms[i].sendDate, "messages are sorted by send date");
  }
  assert.ok(comms[0].sendDate < input.oeStart, "first message is before open enrollment starts");
  const planStartWorking = fromDay(addUnits(toDay(input.planYearStart), 0, "working", WORK_CAL));
  assert.equal(comms[comms.length - 1].sendDate, planStartWorking, "last message goes out on the first working day of the plan year");
  assert.ok(comms[comms.length - 1].sendDate >= input.planYearStart);
  assert.ok(comms.some((c) => c.sendDate > input.oeEnd), "a message goes out after open enrollment ends");
});

test("readiness summary reports days until open enrollment and task counts", () => {
  const generated = generateOpenEnrollmentPlan(baseInput());
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  const r = openEnrollmentReadiness(generated.plan, "2027-10-02");
  assert.equal(r.daysUntilOpenEnrollment, 30);
  assert.match(r.label, /30 days/);
  assert.equal(r.totalTasks, 42);
  assert.equal(r.byPhase.Plan, 8);
  assert.equal(r.byPhase.Compliance, 5);
  assert.equal(r.byPhase.Systems, 7);
  assert.equal(r.byPhase["Communications and readiness"], 6);
  assert.equal(r.byPhase.During, 7);
  assert.equal(r.byPhase.After, 9);
  assert.equal(r.commsMessages, 11);
  const sameDay = openEnrollmentReadiness(generated.plan, "2027-11-01");
  assert.equal(sameDay.daysUntilOpenEnrollment, 0);
  assert.match(sameDay.label, /starts today/);
});

test("workspace keeps the same dates through the engine and builds MS Project XML with dependencies", () => {
  const generated = generateOpenEnrollmentPlan(baseInput());
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  const ws = openEnrollmentWorkspace(generated.plan, "user-1");
  assert.equal(ws.tasks.length, generated.plan.tasks.length);
  const sched = workspaceSchedule(ws);
  for (const planTask of generated.plan.tasks) {
    const t = sched.tasks[planTask.id];
    assert.ok(t, `${planTask.id} is in the workspace`);
    assert.equal(t.start, planTask.start, `${planTask.id} keeps its start date`);
    assert.equal(t.finish, planTask.due, `${planTask.id} keeps its due date`);
  }
  const xml = buildMsProjectXml(ws, sched);
  assert.ok(xml.includes('xmlns="http://schemas.microsoft.com/project"'), "MSPDI namespace is present");
  assert.ok(xml.includes("<Name>Confirm the benefits strategy and budget with leadership</Name>"), "task names are in the XML");
  assert.ok(xml.includes("<PredecessorLink>"), "predecessor links are in the XML");
  assert.ok(xml.includes("<Start>2027-11-01T08:00:00</Start>"), "open enrollment launch task starts on the open enrollment start date");
  // The first task's calculated start date comes from 60 working days before open enrollment.
  assert.equal(generated.plan.firstTaskStart, fromDay(addUnits(toDay("2027-11-01"), -60, "working", WORK_CAL)));
});

test("Excel workbook has the four required tabs", async () => {
  const generated = generateOpenEnrollmentPlan(baseInput());
  assert.equal(generated.ok, true);
  if (!generated.ok) return;
  const buf = await buildOpenEnrollmentXlsx(generated.plan, "2027-01-02");
  assert.ok(buf.length > 2000, "workbook has content");
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
  await wb.xlsx.load(arrayBuffer);
  assert.deepEqual(
    wb.worksheets.map((s) => s.name),
    ["Open Enrollment Timeline", "Task Tracker", "Communications", "Readiness"],
  );
  const tracker = wb.getWorksheet("Task Tracker")!;
  assert.equal(tracker.getRow(1).getCell(9).value, "Dependencies");
  assert.equal(tracker.rowCount, 43, "header plus 42 tasks");
  const comms = wb.getWorksheet("Communications")!;
  assert.equal(comms.rowCount, 12, "header plus 11 messages");
});
