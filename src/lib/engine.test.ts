import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSchedule, simulateSlip, toDay, fromDay, weekdayOf, type EngineTask, type ScheduleInput } from "./engine";

/**
 * Fixed test calendar: Monday 2026-01-05 (ISO) as project start, Monday-Friday working.
 * 2026-01-05 is a Monday.
 */
const START = "2026-01-05";

function mk(id: string, duration: number, deps: EngineTask["dependencies"] = [], extra: Partial<EngineTask> = {}): EngineTask {
  return { id, duration, dependencies: deps, ...extra };
}

function run(tasks: EngineTask[], extra: Partial<ScheduleInput> = {}) {
  return computeSchedule({ tasks, projectStart: START, ...extra });
}

test("date helpers: 2026-01-05 is a Monday", () => {
  assert.equal(weekdayOf(toDay("2026-01-05")), 1);
  assert.equal(fromDay(toDay("2026-01-05")), "2026-01-05");
});

test("FS chain skips the weekend", () => {
  // A: Mon-Fri (5 days). B FS 3 days: Mon-Wed next week. C FS 2 days: Thu-Fri.
  const r = run([mk("A", 5), mk("B", 3, ["A"]), mk("C", 2, ["B"])]);
  assert.equal(r.tasks.A.start, "2026-01-05");
  assert.equal(r.tasks.A.finish, "2026-01-09");
  assert.equal(r.tasks.B.start, "2026-01-12");
  assert.equal(r.tasks.B.finish, "2026-01-14");
  assert.equal(r.tasks.C.start, "2026-01-15");
  assert.equal(r.tasks.C.finish, "2026-01-16");
  assert.equal(r.projectFinish, "2026-01-16");
  assert.equal(r.errors.length, 0);
});

test("FS chain with a 2-day lag on working days", () => {
  // A: Mon-Tue (2 days). Lag 2 working days -> Wed, Thu are lag -> B starts Fri.
  const r = run([mk("A", 2), mk("B", 2, [{ taskId: "A", type: "FS", lag: 2 }])]);
  assert.equal(r.tasks.A.finish, "2026-01-06");
  assert.equal(r.tasks.B.start, "2026-01-09");
  assert.equal(r.tasks.B.finish, "2026-01-12"); // Fri + Mon
  assert.equal(r.projectFinish, "2026-01-12");
});

test("SS with lag, FF and SF dependency types", () => {
  // A: 10 working days (Jan 5 - Jan 16).
  // B SS+2: starts two working days after A starts -> Jan 7. B 5 days -> ends Jan 13.
  // C FF+1: finishes one working day after A finishes -> Jan 19 (Mon). C 3 days -> starts Jan 15.
  // D SF+12 from A start: finishes 12 working days after Jan 5 -> Jan 21. D 2 days -> starts Jan 20.
  const r = run([
    mk("A", 10),
    mk("B", 5, [{ taskId: "A", type: "SS", lag: 2 }]),
    mk("C", 3, [{ taskId: "A", type: "FF", lag: 1 }]),
    mk("D", 2, [{ taskId: "A", type: "SF", lag: 12 }]),
  ]);
  assert.equal(r.tasks.A.start, "2026-01-05");
  assert.equal(r.tasks.A.finish, "2026-01-16");
  assert.equal(r.tasks.B.start, "2026-01-07");
  assert.equal(r.tasks.B.finish, "2026-01-13");
  assert.equal(r.tasks.C.finish, "2026-01-19");
  assert.equal(r.tasks.C.start, "2026-01-15");
  assert.equal(r.tasks.D.finish, "2026-01-21");
  assert.equal(r.tasks.D.start, "2026-01-20");
});

test("holidays are skipped for working-day tasks", () => {
  // Holiday on Wednesday Jan 7. A 3 days: Mon, Tue, Thu -> finish Jan 8. B FS 1 day: Fri Jan 9.
  const r = run([mk("A", 3), mk("B", 1, ["A"])], { calendar: { workingDays: [1, 2, 3, 4, 5], holidays: ["2026-01-07"] } });
  assert.equal(r.tasks.A.start, "2026-01-05");
  assert.equal(r.tasks.A.finish, "2026-01-08");
  assert.equal(r.tasks.B.start, "2026-01-09");
  assert.equal(r.tasks.B.finish, "2026-01-09");
});

test("calendar-day tasks count weekends and holidays", () => {
  // Cal 5 calendar days from Mon Jan 5 -> Fri Jan 9. Next cal 3 days -> Mon Jan 12.
  // Working task after cal task starts on the next working day.
  const r = run([
    mk("A", 5, [], { durationType: "calendar" }),
    mk("B", 3, ["A"], { durationType: "calendar" }),
    mk("C", 1, ["B"]),
  ]);
  assert.equal(r.tasks.A.finish, "2026-01-09");
  assert.equal(r.tasks.B.start, "2026-01-10");
  assert.equal(r.tasks.B.finish, "2026-01-12");
  assert.equal(r.tasks.C.start, "2026-01-13");
});

test("four-day week calendar (Sun-Thu) and custom working days", () => {
  // Working days Sunday(0) to Thursday(4). Start Sun 2026-01-04. 5 days -> Sun,Mon,Tue,Wed,Thu -> finish Thu Jan 8.
  // Next FS task starts Sun Jan 11.
  const r = computeSchedule({
    tasks: [mk("A", 5), mk("B", 1, ["A"])],
    calendar: { workingDays: [0, 1, 2, 3, 4], holidays: [] },
    projectStart: "2026-01-04",
  });
  assert.equal(r.tasks.A.start, "2026-01-04");
  assert.equal(r.tasks.A.finish, "2026-01-08");
  assert.equal(r.tasks.B.start, "2026-01-11");
});

test("critical path and total float on a diamond network", () => {
  // A 2d -> B 4d and C 2d (parallel) -> D 1d (needs B and C).
  // A: Jan 5-6. B: Jan 7-12. C: Jan 7-8. D: Jan 13.
  // Critical: A, B, D. C has 2 days float.
  const r = run([
    mk("A", 2),
    mk("B", 4, ["A"]),
    mk("C", 2, ["A"]),
    mk("D", 1, ["B", "C"]),
  ]);
  assert.equal(r.tasks.C.start, "2026-01-07");
  assert.equal(r.tasks.C.finish, "2026-01-08");
  assert.equal(r.tasks.C.totalFloat, 2);
  assert.equal(r.tasks.C.critical, false);
  assert.equal(r.tasks.B.totalFloat, 0);
  assert.equal(r.tasks.A.critical, true);
  assert.equal(r.tasks.D.critical, true);
  assert.deepEqual([...r.criticalPath].sort(), ["A", "B", "D"]);
  // Late dates for C: it may use its 2 days of float. Late finish Mon Jan 12, late start Fri Jan 9.
  assert.equal(r.tasks.C.lateFinish, "2026-01-12");
  assert.equal(r.tasks.C.lateStart, "2026-01-09");
});

test("slip of 5 working days on a critical task moves dependents and the project finish", () => {
  // A 2d -> B 3d (FS + 1 lag) -> C 2d
  // Base: A Jan 5-6; B starts Jan 8 (lag Jan 7); B Jan 8-12; C Jan 13-14. Finish Jan 14.
  // Slip B by 5 working days: B starts Jan 15, ends Jan 21; C starts Jan 22, ends Jan 23. Finish Jan 23 (+7 working days? no: +5?).
  const input: ScheduleInput = {
    tasks: [mk("A", 2), mk("B", 3, [{ taskId: "A", type: "FS", lag: 1 }]), mk("C", 2, ["B"])],
    projectStart: START,
  };
  const base = computeSchedule(input);
  assert.equal(base.tasks.A.finish, "2026-01-06");
  assert.equal(base.tasks.B.start, "2026-01-08");
  assert.equal(base.tasks.B.finish, "2026-01-12");
  assert.equal(base.tasks.C.start, "2026-01-13");
  assert.equal(base.projectFinish, "2026-01-14");
  assert.deepEqual([...base.criticalPath].sort(), ["A", "B", "C"]);

  const s = simulateSlip(input, "B", 5);
  assert.equal(s.finishMoved, true);
  assert.equal(s.oldFinish, "2026-01-14");
  assert.equal(s.newFinish, "2026-01-21");
  // Jan 14 (Wed) -> Jan 21 (Wed) is 5 working days
  assert.equal(s.finishShiftDays, 5);
  assert.equal(s.slipped.tasks.A.start, "2026-01-05");
  assert.equal(s.slipped.tasks.B.start, "2026-01-15");
  assert.equal(s.slipped.tasks.B.finish, "2026-01-19");
  assert.equal(s.slipped.tasks.C.start, "2026-01-20");
  assert.equal(s.slipped.tasks.C.finish, "2026-01-21");
  assert.deepEqual(
    s.movedTasks.map((m) => m.id).sort(),
    ["B", "C"],
  );
  const bMove = s.movedTasks.find((m) => m.id === "B")!;
  assert.equal(bMove.shiftDays, 5);
  assert.equal(bMove.oldStart, "2026-01-08");
  assert.equal(bMove.newStart, "2026-01-15");
});

test("slip within total float does not move the project finish", () => {
  // Same diamond: C has 2 days float. A slip of 2 days on C keeps the finish.
  const input: ScheduleInput = {
    tasks: [mk("A", 2), mk("B", 4, ["A"]), mk("C", 2, ["A"]), mk("D", 1, ["B", "C"])],
    projectStart: START,
  };
  const s = simulateSlip(input, "C", 2);
  assert.equal(s.base.projectFinish, "2026-01-13");
  assert.equal(s.finishMoved, false);
  assert.equal(s.newFinish, "2026-01-13");
  assert.equal(s.slipped.tasks.C.start, "2026-01-09");
  // A slip of 3 days exceeds the 2-day float and moves D and the finish by 1 day.
  const s2 = simulateSlip(input, "C", 3);
  assert.equal(s2.finishMoved, true);
  assert.equal(s2.newFinish, "2026-01-14");
  assert.equal(s2.finishShiftDays, 1);
});

test("baseline dates and schedule variance", () => {
  const tasks: EngineTask[] = [
    mk("A", 3, [], { baselineStart: "2026-01-05", baselineFinish: "2026-01-07" }),
    mk("B", 2, ["A"], { baselineStart: "2026-01-08", baselineFinish: "2026-01-09" }),
  ];
  const base = computeSchedule({ tasks, projectStart: START });
  assert.equal(base.finishVarianceDays, 0);
  assert.equal(base.tasks.B.finishVariance, 0);
  assert.equal(base.baselineProjectFinish, "2026-01-09");

  // Project starts 2 working days late (Thursday Jan 8): everything shifts 2 working days.
  const late = computeSchedule({
    tasks: [
      { ...tasks[0] },
      { ...tasks[1], dependencies: ["A"] },
    ],
    projectStart: "2026-01-07",
  });
  assert.equal(late.tasks.A.start, "2026-01-07");
  assert.equal(late.tasks.A.finish, "2026-01-09");
  assert.equal(late.tasks.A.finishVariance, 2);
  assert.equal(late.tasks.B.finish, "2026-01-13");
  assert.equal(late.finishVarianceDays, 2);
});

test("circular dependencies are reported, not looped", () => {
  const r = run([mk("A", 2, ["B"]), mk("B", 2, ["A"])]);
  assert.equal(r.errors.length, 1);
  assert.match(r.errors[0], /Circular dependency/);
  assert.ok(r.tasks.A && r.tasks.B);
});

test("milestones (duration 0) and multiple predecessors take the latest start", () => {
  const r = run([
    mk("A", 3),
    mk("B", 5, ["A"]),
    mk("C", 2, ["A"]),
    mk("D", 1, ["B", "C"]),
    mk("M", 0, ["D"]),
  ]);
  assert.equal(r.tasks.D.start, "2026-01-15");
  assert.equal(r.tasks.M.start, "2026-01-16");
  assert.equal(r.tasks.M.finish, "2026-01-16");
  assert.equal(r.projectFinish, "2026-01-16");
});
