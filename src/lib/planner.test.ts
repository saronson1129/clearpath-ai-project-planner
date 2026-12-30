import { test } from "node:test";
import assert from "node:assert/strict";
import { detectKind, generatePlan, PROJECT_KINDS } from "./planner";
import { parseBriefDuration } from "./briefDuration";
import { parsePlanInput } from "./planInput";
import { inferDependenciesFromBrief } from "./dependencyInference";
import { workspaceSchedule } from "./schedule";
import type { Workspace } from "./types";

const BASE = {
  name: "Test project",
  client: "Client",
  startDate: "2026-01-05", // Monday
  currency: "USD",
  ownerId: "user_test",
};

function planFinish(ws: Workspace): string {
  return ws.tasks[ws.tasks.length - 1].finish;
}

const BRIEFS: Record<string, string> = {
  software: "Build a customer portal software application",
  website: "Create a company website",
  hr_system: "Implement a new HR system",
  migration: "Migrate legacy payroll data",
  office_move: "Office move to a new location",
  marketing: "Run a marketing campaign",
  event: "Plan a conference event",
  consulting: "Advisory consulting engagement",
  generic: "Plan a community garden project",
};

function taskByName(ws: Workspace, name: string): { id: string; start: string; finish: string; dependencies: { taskId: string; type: string }[] } {
  const t = ws.tasks.find((x) => x.name === name);
  assert.ok(t, `task not found: ${name}`);
  return t;
}

test("every template plan has a connected dependency network and a clear critical path", () => {
  for (const kind of PROJECT_KINDS) {
    const brief = BRIEFS[kind];
    assert.equal(detectKind(brief), kind, `brief should detect ${kind}`);
    const ws = generatePlan({ ...BASE, brief });
    const n = ws.tasks.length;
    assert.ok(n >= 6, `${kind} should have at least 6 tasks`);

    const ids = ws.tasks.map((t) => t.id);
    const indexOf = new Map(ids.map((id, i) => [id, i]));
    const hasPred = new Array(n).fill(false);
    const hasSucc = new Array(n).fill(false);
    for (let i = 0; i < n; i++) {
      const t = ws.tasks[i];
      assert.ok(t.start && t.finish, `${kind}: task ${t.name} has dates`);
      for (const d of t.dependencies) {
        const p = indexOf.get(d.taskId);
        assert.ok(p !== undefined && p !== i, `${kind}: dependency target exists and is not self`);
        assert.ok(["FS", "SS", "FF", "SF"].includes(d.type), `${kind}: valid dependency type`);
        hasPred[i] = true;
        hasSucc[p!] = true;
      }
    }
    // One start task (index 0), one finish task (last index), no isolated task.
    assert.deepEqual(hasPred.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), [0], `${kind}: only task 1 has no predecessor`);
    assert.deepEqual(hasSucc.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0), [n - 1], `${kind}: only the last task has no successor`);

    // Every task is reachable from the start task.
    const succ = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      for (const d of ws.tasks[i].dependencies) {
        const p = indexOf.get(d.taskId)!;
        succ.set(p, [...(succ.get(p) || []), i]);
      }
    }
    const seen = new Set<number>([0]);
    const stack = [0];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const s of succ.get(cur) || []) {
        if (!seen.has(s)) {
          seen.add(s);
          stack.push(s);
        }
      }
    }
    assert.equal(seen.size, n, `${kind}: dependency network is connected`);

    // The existing engine computes a critical path with no errors.
    const sched = workspaceSchedule(ws);
    assert.equal(sched.errors.length, 0, `${kind}: no schedule errors`);
    assert.ok(sched.criticalPath.length >= 2, `${kind}: critical path has tasks`);
    assert.ok(sched.projectFinish > ws.startDate, `${kind}: project finish is after start`);
  }
});

test("a dependency worded in the brief changes dates and the critical path", () => {
  const baseBrief = "Create a company website for our startup";
  const depBrief = "Create a company website for our startup. Page layouts must start only after the written content is ready.";
  const base = generatePlan({ ...BASE, brief: baseBrief });
  const dep = generatePlan({ ...BASE, brief: depBrief });

  // The inferred link is content -> layouts as finish-to-start.
  const contentIdx = base.tasks.findIndex((t) => t.name === "Write and prepare page content");
  const layoutIdx = base.tasks.findIndex((t) => t.name === "Page layouts and prototype");
  const inferred = inferDependenciesFromBrief(depBrief, base.tasks.map((t) => ({ name: t.name, phase: t.phase })));
  assert.deepEqual(inferred, [{ predecessor: contentIdx, successor: layoutIdx, type: "FS" }]);

  const content = taskByName(dep, "Write and prepare page content");
  const layouts = taskByName(dep, "Page layouts and prototype");
  assert.ok(
    layouts.dependencies.some((d) => d.taskId === content.id && d.type === "FS"),
    "layout task depends on content task",
  );

  // Dates move later because the layout work now waits for the content.
  const baseLayouts = taskByName(base, "Page layouts and prototype");
  const baseBuild = taskByName(base, "Build pages and components");
  const depBuild = taskByName(dep, "Build pages and components");
  assert.ok(layouts.start > baseLayouts.start, "layout start moves later");
  assert.ok(depBuild.start > baseBuild.start, "build start moves later");
  assert.ok(dep.tasks[dep.tasks.length - 1].finish > base.tasks[base.tasks.length - 1].finish, "project finish moves later");

  // The critical path changes: the content task becomes critical.
  const baseSched = workspaceSchedule(base);
  const depSched = workspaceSchedule(dep);
  assert.equal(baseSched.errors.length, 0);
  assert.equal(depSched.errors.length, 0);
  assert.ok(!baseSched.criticalPath.includes(content.id), "content is not critical without the link");
  assert.ok(depSched.criticalPath.includes(content.id), "content is critical with the link");
  assert.notDeepEqual(depSched.criticalPath, baseSched.criticalPath);
  assert.ok(depSched.tasks[layouts.id] && depSched.tasks[layouts.id].critical);
});

test("brief wording patterns map to FS, SS and FF links", () => {
  const software = generatePlan({ ...BASE, brief: "Build a software application" });
  const softwareTasks = software.tasks.map((t) => ({ name: t.name, phase: t.phase }));
  const website = generatePlan({ ...BASE, brief: "Create a company website" });
  const websiteTasks = website.tasks.map((t) => ({ name: t.name, phase: t.phase }));
  const idx = (tasks: { name: string }[], name: string) => tasks.findIndex((t) => t.name === name);

  // "needs ... first" -> finish-to-start
  const needs = inferDependenciesFromBrief("System testing needs the integration and feature completion first.", softwareTasks);
  assert.deepEqual(needs, [{ predecessor: idx(softwareTasks, "Integration and feature completion"), successor: idx(softwareTasks, "System testing and bug fixing"), type: "FS" }]);

  // "once ... is complete" -> finish-to-start
  const once = inferDependenciesFromBrief("Training can begin once the cross-browser and mobile testing is complete.", websiteTasks);
  assert.deepEqual(once, [{ predecessor: idx(websiteTasks, "Cross-browser and mobile testing"), successor: idx(websiteTasks, "Post-launch support and training"), type: "FS" }]);

  // "then" chain -> finish-to-start links
  const then = inferDependenciesFromBrief("Write the content, then build the pages, then launch to production.", websiteTasks);
  assert.deepEqual(then, [
    { predecessor: idx(websiteTasks, "Write and prepare page content"), successor: idx(websiteTasks, "Build pages and components"), type: "FS" },
    { predecessor: idx(websiteTasks, "Build pages and components"), successor: idx(websiteTasks, "Launch to production"), type: "FS" },
  ]);

  // Parallel work -> start-to-start
  const ss = inferDependenciesFromBrief("Backend API and frontend screens run in parallel.", softwareTasks);
  assert.deepEqual(ss, [{ predecessor: idx(softwareTasks, "Backend API and database setup"), successor: idx(softwareTasks, "Frontend screens and user flows"), type: "SS" }]);

  // Work that finishes together -> finish-to-finish
  const ff = inferDependenciesFromBrief("Backend API and frontend screens finish at the same time.", softwareTasks);
  assert.deepEqual(ff, [{ predecessor: idx(softwareTasks, "Backend API and database setup"), successor: idx(softwareTasks, "Frontend screens and user flows"), type: "FF" }]);

  // A generated plan from a brief with parallel wording keeps the SS link.
  const parallelPlan = generatePlan({ ...BASE, brief: "Build a software application. Backend API and frontend screens finish at the same time." });
  const backend = taskByName(parallelPlan, "Backend API and database setup");
  const frontend = taskByName(parallelPlan, "Frontend screens and user flows");
  assert.ok(frontend.dependencies.some((d) => d.taskId === backend.id && d.type === "FF"));
});

test("brief links that would create a loop are ignored and the plan stays valid", () => {
  // The template already has launch -> support. The brief asks for the reverse.
  const brief = "Create a company website. Launch to production cannot start until post-launch support and training is complete.";
  const ws = generatePlan({ ...BASE, brief });
  const sched = workspaceSchedule(ws);
  assert.equal(sched.errors.length, 0);
  const launch = taskByName(ws, "Launch to production");
  const support = taskByName(ws, "Post-launch support and training");
  assert.ok(support.dependencies.some((d) => d.taskId === launch.id));
  assert.ok(!launch.dependencies.some((d) => d.taskId === support.id));
});

test("month and year durations in briefs convert to working weeks (1 month = 4 weeks = 20 working days)", () => {
  const cases: [string, number, number][] = [
    ["Implement the platform in 6 months.", 6, 24],
    ["Build the portal over six months.", 6, 24],
    ["Launch the website in six months.", 6, 24],
    ["Deliver the rollout over 3 months.", 3, 12],
    ["Run a 6-month programme.", 6, 24],
    ["Complete the work in half a year.", 6, 24],
    ["Finish within one year.", 12, 48],
    ["Plan the migration for 12 months.", 12, 48],
    ["A 1.5 years programme.", 18, 72],
    ["A twenty-four month roadmap.", 24, 96],
    ["A three-year strategy.", 36, 104],
  ];
  for (const [brief, months, weeks] of cases) {
    const d = parseBriefDuration(brief);
    assert.ok(d, `should read a duration from: ${brief}`);
    assert.equal(d!.months, months, brief);
    assert.equal(d!.weeks, weeks, brief);
  }
  assert.equal(parseBriefDuration("Launch the site in 8 weeks."), undefined);
  assert.equal(parseBriefDuration("Send a monthly status report."), undefined);
  assert.equal(parseBriefDuration("Build a new company website."), undefined);
});

test("the planner uses a month duration from the brief when the weeks field is not set", () => {
  const withMonths = generatePlan({ ...BASE, brief: "Build a software application for our startup in six months." });
  const explicit = generatePlan({ ...BASE, brief: "Build a software application for our startup in six months.", durationWeeks: 24 });
  const base = generatePlan({ ...BASE, brief: "Build a software application for our startup." });
  assert.equal(planFinish(withMonths), planFinish(explicit), "six months equals 24 weeks");
  assert.ok(planFinish(withMonths) > planFinish(base), "month duration moves the finish date later than the default template");

  const oneYear = generatePlan({ ...BASE, brief: "Build a software application for our startup in one year." });
  assert.ok(planFinish(oneYear) > planFinish(withMonths), "one year plans for longer than six months");
});

test("every project template uses a month duration from the brief", () => {
  for (const kind of PROJECT_KINDS) {
    const baseBrief = `${BRIEFS[kind]}.`;
    const monthBrief = `${BRIEFS[kind]} in 6 months.`;
    assert.equal(detectKind(monthBrief), kind, `brief with months should detect ${kind}`);
    const base = generatePlan({ ...BASE, brief: baseBrief });
    const fromBrief = generatePlan({ ...BASE, brief: monthBrief });
    const explicit = generatePlan({ ...BASE, brief: monthBrief, durationWeeks: 24 });
    assert.equal(planFinish(fromBrief), planFinish(explicit), `${kind}: six months equals 24 weeks`);
    assert.ok(planFinish(fromBrief) > planFinish(base), `${kind}: month duration extends the plan`);
  }
});

test("the weeks field keeps an explicit value, but a default value uses the brief months", () => {
  const body = (weeks: number, brief: string, durationWeeksIsDefault?: boolean) => ({
    name: "Test project",
    client: "Client",
    brief,
    startDate: "2026-01-05",
    currency: "USD",
    durationWeeks: weeks,
    ...(durationWeeksIsDefault === undefined ? {} : { durationWeeksIsDefault }),
  });
  const auto = parsePlanInput(body(8, "Build a portal in 6 months.", true), "user_test");
  assert.equal(auto.input?.durationWeeks, 24);
  const legacyDefault = parsePlanInput(body(8, "Build a portal in 6 months."), "user_test");
  assert.equal(legacyDefault.input?.durationWeeks, 24);
  const explicit = parsePlanInput(body(12, "Build a portal in 6 months.", false), "user_test");
  assert.equal(explicit.input?.durationWeeks, 12, "explicit weeks field value wins");
  const typedDefault = parsePlanInput(body(8, "Build a portal in 6 months.", false), "user_test");
  assert.equal(typedDefault.input?.durationWeeks, 8, "8 typed by the user is an explicit choice");
  const noMonths = parsePlanInput(body(8, "Build a portal.", true), "user_test");
  assert.equal(noMonths.input?.durationWeeks, 8);
});
